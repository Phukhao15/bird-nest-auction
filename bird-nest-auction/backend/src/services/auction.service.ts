/**
 * AuctionService
 * Core business logic for the Bird's Nest Auction System
 *
 * Key rules enforced:
 * 1. Blind Bid  — buyers cannot see competitors' prices
 * 2. Bid limit  — max 2 bids per buyer per product
 *                 if buyer was previously 1st, they get 1 extra chance
 * 3. Reserve    — if winning bid < reservePrice at close, product is withdrawn
 * 4. Quick-close — if any bid ≥ quickClosePrice, that product closes instantly
 * 5. Anomaly    — bid deviating >200% from current average is flagged
 * 6. Post-cancel — seller may cancel ≤2 bags; 2nd place wins;
 *                  blocked if price gap ≤20%
 * 7. Service fee — 1% deducted from seller payout
 */

import { Decimal } from '@prisma/client/runtime/library';
import { ProductStatus, TransactionStatus } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { AppError } from '../middleware/error.middleware';
import { logger } from '../utils/logger';

const SERVICE_FEE = parseFloat(process.env.SERVICE_FEE_PERCENT || '1') / 100;
const ANOMALY_THRESHOLD = 2.0;       // 200% deviation from running avg
const MAX_BIDS_PER_BUYER = 2;
const POST_CANCEL_MAX = 2;
const POST_CANCEL_MIN_GAP = 0.20;    // 20% minimum gap to allow cancel

// ─────────────────────────────────────────────────────────────
//  Bid placement
// ─────────────────────────────────────────────────────────────

export async function placeBid(
  productId: string,
  buyerId: string,
  amount: number,
): Promise<{ bid: object; status: string; isWinning: boolean }> {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({
      where: { id: productId },
      include: { table: true },
    });

    if (!product) throw new AppError(404, 'Product not found');
    if (product.status !== 'ACTIVE') throw new AppError(400, 'Product is not open for bidding');
    if (!product.table || product.table.status !== 'OPEN')
      throw new AppError(400, 'Auction table is not open');

    // Count existing bids by this buyer on this product
    const existingBids = await tx.bid.findMany({
      where: { productId, buyerId },
      orderBy: { bidNumber: 'asc' },
    });

    const currentBidCount = existingBids.length;

    // Check if this buyer was ever in 1st place (gets +1 extra)
    const wasEverLeading = await tx.bid.findFirst({
      where: { productId, buyerId },
    });

    // Get current 1st-place holder
    const topBid = await tx.bid.findFirst({
      where: { productId },
      orderBy: { amount: 'desc' },
    });

    const buyerIsCurrentLeader = topBid?.buyerId === buyerId;
    const maxAllowed = wasEverLeading && !buyerIsCurrentLeader
      ? MAX_BIDS_PER_BUYER + 1  // extra chance if outbid
      : MAX_BIDS_PER_BUYER;

    if (currentBidCount >= maxAllowed) {
      throw new AppError(400, `คุณใช้สิทธิ์เสนอราคาครบแล้ว (${maxAllowed} ครั้ง)`);
    }

    // ── Anomaly detection ──
    const allBids = await tx.bid.findMany({ where: { productId } });
    let isAnomaly = false;
    if (allBids.length > 0) {
      const avg = allBids.reduce((s, b) => s + Number(b.amount), 0) / allBids.length;
      const deviation = Math.abs(amount - avg) / avg;
      if (deviation > ANOMALY_THRESHOLD) {
        isAnomaly = true;
        logger.warn(`⚠️  Anomaly bid detected: product=${productId} buyer=${buyerId} amount=${amount} avg=${avg.toFixed(0)}`);

        await tx.anomalyAlert.create({
          data: {
            bidId: 'pending',
            productId,
            buyerId,
            amount: new Decimal(amount),
            avgAmount: new Decimal(avg),
            deviation: new Decimal(deviation),
          },
        });
      }
    }

    // Create the bid
    const bid = await tx.bid.create({
      data: {
        productId,
        buyerId,
        amount: new Decimal(amount),
        bidNumber: currentBidCount + 1,
        isAnomaly,
      },
    });

    // Update anomaly alert with real bid ID
    if (isAnomaly) {
      await tx.anomalyAlert.updateMany({
        where: { productId, buyerId, bidId: 'pending' },
        data: { bidId: bid.id },
      });
    }

    // Recalculate which bids are winning
    await recalculateWinners(tx, productId);

    // Check quick-close price
    const updatedProduct = await tx.product.findUnique({ where: { id: productId } });
    if (updatedProduct?.quickClosePrice && amount >= Number(updatedProduct.quickClosePrice)) {
      await closeProductAuction(tx, productId, 'QUICK_CLOSE');
    }

    const isWinning = (
      await tx.bid.findFirst({ where: { productId, isWinning: true } })
    )?.buyerId === buyerId;

    return { bid, status: isAnomaly ? 'ANOMALY' : 'OK', isWinning };
  });
}

// ─────────────────────────────────────────────────────────────
//  Recalculate winning bids after any new bid
// ─────────────────────────────────────────────────────────────

async function recalculateWinners(tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0], productId: string) {
  // Reset all
  await tx.bid.updateMany({ where: { productId }, data: { isWinning: false } });

  // Get per-buyer max bids
  const bids = await tx.bid.findMany({
    where: { productId },
    orderBy: [{ amount: 'desc' }, { createdAt: 'asc' }],
  });

  // Best bid per buyer
  const seen = new Set<string>();
  const rankedBids: typeof bids = [];
  for (const b of bids) {
    if (!seen.has(b.buyerId)) {
      seen.add(b.buyerId);
      rankedBids.push(b);
    }
  }

  // Top 2
  const [first, second] = rankedBids;
  if (first) await tx.bid.update({ where: { id: first.id }, data: { isWinning: true } });

  return { first, second };
}

// ─────────────────────────────────────────────────────────────
//  Close single product auction
// ─────────────────────────────────────────────────────────────

async function closeProductAuction(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  productId: string,
  reason: string,
) {
  const product = await tx.product.findUnique({
    where: { id: productId },
    include: { bids: { orderBy: { amount: 'desc' } } },
  });
  if (!product || product.status !== 'ACTIVE') return;

  // Get best bid per buyer
  const bestBidByBuyer = new Map<string, (typeof product.bids)[0]>();
  for (const bid of product.bids) {
    if (!bestBidByBuyer.has(bid.buyerId) || Number(bid.amount) > Number(bestBidByBuyer.get(bid.buyerId)!.amount)) {
      bestBidByBuyer.set(bid.buyerId, bid);
    }
  }
  const ranked = Array.from(bestBidByBuyer.values()).sort((a, b) => Number(b.amount) - Number(a.amount));
  const winner = ranked[0];

  if (!winner) {
    // No bids — withdrawn
    await tx.product.update({ where: { id: productId }, data: { status: 'WITHDRAWN' } });
    return;
  }

  const winningAmount = Number(winner.amount);

  // Reserve price check
  if (product.reservePrice && winningAmount < Number(product.reservePrice)) {
    await tx.product.update({
      where: { id: productId },
      data: { status: 'WITHDRAWN', finalPrice: new Decimal(winningAmount) },
    });
    logger.info(`Product ${productId} withdrawn — reserve not met (${winningAmount} < ${product.reservePrice})`);
    return;
  }

  // Mark as sold
  const fee = winningAmount * SERVICE_FEE;
  const netSeller = winningAmount - fee;

  await tx.product.update({
    where: { id: productId },
    data: { status: 'SOLD', finalPrice: new Decimal(winningAmount) },
  });

  // Create transaction record
  await tx.transaction.create({
    data: {
      productId,
      buyerId: winner.buyerId,
      sellerId: product.sellerId,
      salePrice: new Decimal(winningAmount),
      serviceFee: new Decimal(fee),
      netSellerAmount: new Decimal(netSeller),
      status: TransactionStatus.PENDING,
    },
  });

  logger.info(`✅ Product ${productId} SOLD for ${winningAmount} [${reason}]`);
}

// ─────────────────────────────────────────────────────────────
//  Close entire table
// ─────────────────────────────────────────────────────────────

export async function closeTable(tableId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const table = await tx.auctionTable.findUnique({
      where: { id: tableId },
      include: { products: { where: { status: 'ACTIVE' } } },
    });

    if (!table) throw new AppError(404, 'Table not found');
    if (table.status === 'CLOSED') return;

    // Close all active products on this table
    for (const product of table.products) {
      await closeProductAuction(tx, product.id, 'TABLE_CLOSE');
    }

    await tx.auctionTable.update({
      where: { id: tableId },
      data: { status: 'CLOSED', closedAt: new Date() },
    });
  });
  logger.info(`🏁 Table ${tableId} closed`);
}

// ─────────────────────────────────────────────────────────────
//  Seller post-auction cancel
// ─────────────────────────────────────────────────────────────

export async function sellerCancelBag(
  productId: string,
  sellerId: string,
  reason: string,
): Promise<{ newWinner: string | null }> {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({
      where: { id: productId },
      include: {
        bids: { orderBy: { amount: 'desc' } },
        transaction: true,
      },
    });

    if (!product) throw new AppError(404, 'Product not found');
    if (product.sellerId !== sellerId) throw new AppError(403, 'Not your product');
    if (product.status !== 'SOLD') throw new AppError(400, 'Product is not in SOLD status');

    // Check how many bags seller already cancelled this session
    const tableId = product.tableId;
    const cancelledCount = await tx.product.count({
      where: { sellerId, tableId, cancelledBySeller: true },
    });
    if (cancelledCount >= POST_CANCEL_MAX)
      throw new AppError(400, `คุณใช้สิทธิ์ยกเลิกครบ ${POST_CANCEL_MAX} ถุงแล้ว`);

    // Get 1st and 2nd place buyers
    const bestBidByBuyer = new Map<string, (typeof product.bids)[0]>();
    for (const bid of product.bids) {
      if (!bestBidByBuyer.has(bid.buyerId) || Number(bid.amount) > Number(bestBidByBuyer.get(bid.buyerId)!.amount)) {
        bestBidByBuyer.set(bid.buyerId, bid);
      }
    }
    const ranked = Array.from(bestBidByBuyer.values()).sort((a, b) => Number(b.amount) - Number(a.amount));
    const [first, second] = ranked;

    if (!second) {
      // Only one bidder — cannot cancel
      throw new AppError(400, 'ไม่มีผู้ประมูลลำดับที่ 2 ไม่สามารถยกเลิกได้');
    }

    // Check price gap ≤ 20% rule
    const gap = (Number(first.amount) - Number(second.amount)) / Number(first.amount);
    if (gap <= POST_CANCEL_MIN_GAP) {
      throw new AppError(400, `ส่วนต่างราคาไม่เกิน 20% (${(gap * 100).toFixed(1)}%) ไม่สามารถใช้สิทธิ์ยกเลิกได้`);
    }

    // Cancel original transaction
    if (product.transaction) {
      await tx.transaction.update({
        where: { id: product.transaction.id },
        data: { status: TransactionStatus.CANCELLED },
      });
    }

    // Create new transaction for 2nd-place buyer
    const newAmount = Number(second.amount);
    const fee = newAmount * SERVICE_FEE;

    await tx.transaction.create({
      data: {
        productId,
        buyerId: second.buyerId,
        sellerId,
        salePrice: new Decimal(newAmount),
        serviceFee: new Decimal(fee),
        netSellerAmount: new Decimal(newAmount - fee),
        status: TransactionStatus.PENDING,
      },
    });

    await tx.product.update({
      where: { id: productId },
      data: {
        cancelledBySeller: true,
        cancelReason: reason,
        finalPrice: new Decimal(newAmount),
      },
    });

    return { newWinner: second.buyerId };
  });
}

// ─────────────────────────────────────────────────────────────
//  Get real-time bid summary for seller view
// ─────────────────────────────────────────────────────────────

export async function getBidSummary(productId: string) {
  const bids = await prisma.bid.findMany({
    where: { productId },
    orderBy: { amount: 'desc' },
  });

  const bestBidByBuyer = new Map<string, (typeof bids)[0]>();
  for (const bid of bids) {
    if (!bestBidByBuyer.has(bid.buyerId) || Number(bid.amount) > Number(bestBidByBuyer.get(bid.buyerId)!.amount)) {
      bestBidByBuyer.set(bid.buyerId, bid);
    }
  }
  const ranked = Array.from(bestBidByBuyer.values()).sort((a, b) => Number(b.amount) - Number(a.amount));

  const first = ranked[0];
  const second = ranked[1];
  const firstAmt = first ? Number(first.amount) : 0;
  const secondAmt = second ? Number(second.amount) : 0;
  const diffPct = firstAmt > 0 && secondAmt > 0
    ? ((firstAmt - secondAmt) / firstAmt * 100).toFixed(1)
    : null;

  return {
    firstPrice: firstAmt || null,
    secondPrice: secondAmt || null,
    diffPercent: diffPct,
    totalBids: bids.length,
    uniqueBuyers: bestBidByBuyer.size,
  };
}

// ─────────────────────────────────────────────────────────────
//  Bulk fight-back: buyer re-bids all outbid products at once
// ─────────────────────────────────────────────────────────────

export async function bulkFightBack(
  buyerId: string,
  bids: Array<{ productId: string; amount: number }>,
): Promise<Array<{ productId: string; result: string }>> {
  const results: Array<{ productId: string; result: string }> = [];
  for (const { productId, amount } of bids) {
    try {
      await placeBid(productId, buyerId, amount);
      results.push({ productId, result: 'OK' });
    } catch (err) {
      results.push({ productId, result: (err as Error).message });
    }
  }
  return results;
}
