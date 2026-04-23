import { Router, Response } from 'express';
import { authenticate, requireRole, AuthRequest } from '../middleware/auth.middleware';
import { prisma } from '../utils/prisma';
import { AppError } from '../middleware/error.middleware';
import { getBidSummary, sellerCancelBag } from '../services/auction.service';
import { Decimal } from '@prisma/client/runtime/library';

const router = Router();
router.use(authenticate);

// GET /api/products — list products (filtered by role)
router.get('/', async (req: AuthRequest, res: Response) => {
  const { tableId, sessionId, status } = req.query;

  const where: Record<string, unknown> = {};
  if (tableId) where.tableId = tableId;
  if (status) where.status = status;
  if (sessionId) where.table = { sessionId };

  // Sellers only see their own products
  if (req.user!.role === 'SELLER') {
    where.sellerId = req.user!.id;
  }

  const products = await prisma.product.findMany({
    where,
    include: {
      seller: { select: { firstName: true, lastName: true } },
      table: { select: { tableNumber: true, status: true, closeAt: true } },
      scoring: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  res.json(products);
});

// GET /api/products/:id — single product detail
router.get('/:id', async (req: AuthRequest, res: Response) => {
  const product = await prisma.product.findUnique({
    where: { id: req.params.id },
    include: {
      seller: { select: { firstName: true, lastName: true } },
      table: true,
      scoring: true,
      transaction: req.user!.role === 'ADMIN' || req.user!.role === 'SELLER' ? true : false,
    },
  });
  if (!product) throw new AppError(404, 'Product not found');

  // Sellers can only view their own
  if (req.user!.role === 'SELLER' && product.sellerId !== req.user!.id)
    throw new AppError(403, 'Forbidden');

  // Include bid summary for seller (1st/2nd price + diff %)
  let bidSummary = null;
  if (req.user!.role === 'SELLER' || req.user!.role === 'ADMIN') {
    bidSummary = await getBidSummary(product.id);
  }

  res.json({ ...product, bidSummary });
});

// POST /api/products — Admin weighs in a new bag
router.post('/', requireRole('ADMIN'), async (req: AuthRequest, res: Response) => {
  const { bagNumber, sellerId, tableId, weightGrams, grade, nestType, memoPrice, quickClosePrice, clusterId } = req.body;

  const product = await prisma.product.create({
    data: {
      bagNumber,
      sellerId,
      tableId,
      weightGrams: parseInt(weightGrams),
      grade,
      nestType,
      memoPrice: memoPrice ? new Decimal(memoPrice) : undefined,
      quickClosePrice: quickClosePrice ? new Decimal(quickClosePrice) : undefined,
      clusterId,
      status: 'PENDING',
    },
  });

  res.status(201).json(product);
});

// PATCH /api/products/:id — Seller sets memo / reserve / quick-close price
router.patch('/:id', async (req: AuthRequest, res: Response) => {
  const { memoPrice, quickClosePrice, reservePrice } = req.body;

  const product = await prisma.product.findUnique({ where: { id: req.params.id } });
  if (!product) throw new AppError(404, 'Product not found');

  // Only seller or admin can update pricing
  if (req.user!.role === 'SELLER' && product.sellerId !== req.user!.id)
    throw new AppError(403, 'Forbidden');
  if (!['SELLER', 'ADMIN'].includes(req.user!.role))
    throw new AppError(403, 'Forbidden');

  const updated = await prisma.product.update({
    where: { id: req.params.id },
    data: {
      ...(memoPrice !== undefined ? { memoPrice: new Decimal(memoPrice) } : {}),
      ...(quickClosePrice !== undefined ? { quickClosePrice: new Decimal(quickClosePrice) } : {}),
      ...(reservePrice !== undefined ? { reservePrice: new Decimal(reservePrice) } : {}),
    },
  });
  res.json(updated);
});

// POST /api/products/:id/activate — Admin activates product for bidding
router.post('/:id/activate', requireRole('ADMIN'), async (req: AuthRequest, res: Response) => {
  const product = await prisma.product.update({
    where: { id: req.params.id },
    data: { status: 'ACTIVE' },
  });
  res.json(product);
});

// POST /api/products/:id/cancel — Seller post-auction cancel
router.post('/:id/cancel', requireRole('SELLER'), async (req: AuthRequest, res: Response) => {
  const { reason } = req.body;
  const result = await sellerCancelBag(req.params.id, req.user!.id, reason || '');
  res.json({ message: 'Cancelled', newWinner: result.newWinner });
});

// GET /api/products/:id/bid-summary — Real-time 1st/2nd summary (seller/admin)
router.get('/:id/bid-summary', requireRole('SELLER', 'ADMIN'), async (req: AuthRequest, res: Response) => {
  const summary = await getBidSummary(req.params.id);
  res.json(summary);
});

export default router;
