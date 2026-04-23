import { Router, Response } from 'express';
import { authenticate, requireRole, AuthRequest } from '../middleware/auth.middleware';
import { prisma } from '../utils/prisma';
import { placeBid, bulkFightBack } from '../services/auction.service';
import { AppError } from '../middleware/error.middleware';

const router = Router();
router.use(authenticate);

// POST /api/bids — place a bid
router.post('/', requireRole('BUYER'), async (req: AuthRequest, res: Response) => {
  const { productId, amount } = req.body;
  if (!productId || !amount) throw new AppError(400, 'productId and amount required');

  const result = await placeBid(productId, req.user!.id, parseFloat(amount));
  res.status(201).json(result);
});

// POST /api/bids/bulk — bulk fight-back
router.post('/bulk', requireRole('BUYER'), async (req: AuthRequest, res: Response) => {
  const { bids } = req.body; // [{ productId, amount }]
  if (!Array.isArray(bids) || bids.length === 0)
    throw new AppError(400, 'bids array required');

  const results = await bulkFightBack(req.user!.id, bids);
  res.json(results);
});

// GET /api/bids/my — buyer's own bid history
router.get('/my', requireRole('BUYER'), async (req: AuthRequest, res: Response) => {
  const bids = await prisma.bid.findMany({
    where: { buyerId: req.user!.id },
    include: {
      product: {
        include: {
          table: { select: { tableNumber: true, session: { select: { name: true } } } },
          scoring: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  // For each product, show buyer's own position (without exposing others' prices)
  const enriched = await Promise.all(
    bids.map(async (bid) => {
      const myBestBid = await prisma.bid.aggregate({
        where: { productId: bid.productId, buyerId: req.user!.id },
        _max: { amount: true },
      });

      // Is buyer currently winning?
      const topBid = await prisma.bid.findFirst({
        where: { productId: bid.productId, isWinning: true },
      });

      return {
        ...bid,
        myBestAmount: myBestBid._max.amount,
        isCurrentlyWinning: topBid?.buyerId === req.user!.id,
      };
    }),
  );

  res.json(enriched);
});

// GET /api/bids/product/:productId — admin/expert: all bids for a product
router.get('/product/:productId', requireRole('ADMIN', 'EXPERT'), async (req: AuthRequest, res: Response) => {
  const bids = await prisma.bid.findMany({
    where: { productId: req.params.productId },
    include: { buyer: { select: { id: true, firstName: true, lastName: true, email: true } } },
    orderBy: { amount: 'desc' },
  });
  res.json(bids);
});

export default router;
