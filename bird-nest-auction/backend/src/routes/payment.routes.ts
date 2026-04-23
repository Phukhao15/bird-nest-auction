import { Router, Response } from 'express';
import { authenticate, requireRole, AuthRequest } from '../middleware/auth.middleware';
import { prisma } from '../utils/prisma';
import { AppError } from '../middleware/error.middleware';
import QRCode from 'qrcode';

const router = Router();
router.use(authenticate);

// POST /api/payments/generate-qr — generate PromptPay QR for a transaction
router.post('/generate-qr', requireRole('BUYER', 'ADMIN'), async (req: AuthRequest, res: Response) => {
  const { transactionId } = req.body;
  if (!transactionId) throw new AppError(400, 'transactionId required');

  const txn = await prisma.transaction.findUnique({
    where: { id: transactionId },
    include: { product: { select: { bagNumber: true } } },
  });
  if (!txn) throw new AppError(404, 'Transaction not found');
  if (req.user!.role === 'BUYER' && txn.buyerId !== req.user!.id)
    throw new AppError(403, 'Forbidden');

  // PromptPay payload (simplified)
  const promptPayId = process.env.PROMPTPAY_ID || '0812345678';
  const amount = Number(txn.salePrice).toFixed(2);
  const payload = `PromptPay:${promptPayId}:${amount}:${transactionId}`;

  const qrDataUrl = await QRCode.toDataURL(payload, { width: 300, margin: 2 });

  const payment = await prisma.payment.create({
    data: {
      transactionId,
      amount: txn.salePrice,
      method: 'PROMPTPAY',
      reference: transactionId.slice(0, 8).toUpperCase(),
      qrCodeData: qrDataUrl,
    },
  });

  res.json({ payment, qrDataUrl });
});

// POST /api/payments/:id/confirm — Admin confirms payment received
router.post('/:id/confirm', requireRole('ADMIN'), async (req: AuthRequest, res: Response) => {
  const payment = await prisma.payment.update({
    where: { id: req.params.id },
    data: { isPaid: true, paidAt: new Date() },
  });

  // Update transaction status
  await prisma.transaction.update({
    where: { id: payment.transactionId },
    data: { status: 'PAID', paidAt: new Date() },
  });

  res.json(payment);
});

// GET /api/payments/my — buyer's own payments
router.get('/my', requireRole('BUYER'), async (req: AuthRequest, res: Response) => {
  const transactions = await prisma.transaction.findMany({
    where: { buyerId: req.user!.id },
    include: {
      product: { select: { bagNumber: true, weightGrams: true, grade: true } },
      payments: true,
    },
    orderBy: { createdAt: 'desc' },
  });
  res.json(transactions);
});

// GET /api/payments/seller/summary — seller's payout summary
router.get('/seller/summary', requireRole('SELLER'), async (req: AuthRequest, res: Response) => {
  const transactions = await prisma.transaction.findMany({
    where: { sellerId: req.user!.id },
    include: {
      product: { select: { bagNumber: true, weightGrams: true, grade: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const totalSalePrice = transactions.reduce((s, t) => s + Number(t.salePrice), 0);
  const totalFee = transactions.reduce((s, t) => s + Number(t.serviceFee), 0);
  const totalNet = transactions.reduce((s, t) => s + Number(t.netSellerAmount), 0);

  res.json({ transactions, totalSalePrice, totalFee, totalNet });
});

export default router;
