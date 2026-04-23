import { Router, Response } from 'express';
import { authenticate, requireRole, AuthRequest } from '../middleware/auth.middleware';
import { prisma } from '../utils/prisma';

const router = Router();
router.use(authenticate, requireRole('ADMIN'));

// GET /api/admin/dashboard — overview stats
router.get('/dashboard', async (_req, res: Response) => {
  const [
    totalSessions,
    totalProducts,
    totalSold,
    totalRevenue,
    pendingAnomalies,
    pendingTransactions,
  ] = await Promise.all([
    prisma.auctionSession.count(),
    prisma.product.count(),
    prisma.product.count({ where: { status: 'SOLD' } }),
    prisma.transaction.aggregate({ _sum: { salePrice: true } }),
    prisma.anomalyAlert.count({ where: { resolved: false } }),
    prisma.transaction.count({ where: { status: 'PENDING' } }),
  ]);

  res.json({
    totalSessions,
    totalProducts,
    totalSold,
    totalRevenue: totalRevenue._sum.salePrice || 0,
    pendingAnomalies,
    pendingTransactions,
  });
});

// GET /api/admin/anomalies — list unresolved anomaly alerts
router.get('/anomalies', async (_req, res: Response) => {
  const alerts = await prisma.anomalyAlert.findMany({
    where: { resolved: false },
    orderBy: { createdAt: 'desc' },
  });
  res.json(alerts);
});

// PATCH /api/admin/anomalies/:id/resolve
router.patch('/anomalies/:id/resolve', async (req: AuthRequest, res: Response) => {
  const alert = await prisma.anomalyAlert.update({
    where: { id: req.params.id },
    data: { resolved: true, resolvedBy: req.user!.id, resolvedAt: new Date(), notes: req.body.notes },
  });
  res.json(alert);
});

// GET /api/admin/users — list all users
router.get('/users', async (req, res: Response) => {
  const { role } = req.query;
  const users = await prisma.user.findMany({
    where: role ? { role: role as string as any } : undefined,
    select: {
      id: true, email: true, firstName: true, lastName: true,
      role: true, phone: true, isActive: true, createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });
  res.json(users);
});

// PATCH /api/admin/users/:id — update user status
router.patch('/users/:id', async (req, res: Response) => {
  const { isActive } = req.body;
  const user = await prisma.user.update({
    where: { id: req.params.id },
    data: { isActive },
    select: { id: true, email: true, isActive: true },
  });
  res.json(user);
});

// GET /api/admin/transactions — settlement dashboard
router.get('/transactions', async (req, res: Response) => {
  const { status } = req.query;
  const transactions = await prisma.transaction.findMany({
    where: status ? { status: status as any } : undefined,
    include: {
      product: { select: { bagNumber: true, weightGrams: true, grade: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
  res.json(transactions);
});

// PATCH /api/admin/transactions/:id/settle — mark as settled
router.patch('/transactions/:id/settle', async (req: AuthRequest, res: Response) => {
  const txn = await prisma.transaction.update({
    where: { id: req.params.id },
    data: { status: 'SETTLED', settledAt: new Date() },
  });
  res.json(txn);
});

export default router;
