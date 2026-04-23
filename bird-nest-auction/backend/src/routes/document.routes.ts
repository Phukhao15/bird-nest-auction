import { Router, Response } from 'express';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { authenticate, requireRole, AuthRequest } from '../middleware/auth.middleware';
import { prisma } from '../utils/prisma';
import { AppError } from '../middleware/error.middleware';

const router = Router();
router.use(authenticate);

// ── Utility: create basic PDF ──
async function createBasicPDF(title: string, lines: string[]): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595, 842]); // A4
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  let y = 800;
  page.drawText(title, { x: 50, y, size: 18, font: boldFont, color: rgb(0.1, 0.1, 0.5) });
  y -= 40;

  for (const line of lines) {
    page.drawText(line, { x: 50, y, size: 11, font });
    y -= 20;
    if (y < 50) break;
  }

  page.drawText(`Generated: ${new Date().toISOString()}`, {
    x: 50, y: 30, size: 8, font, color: rgb(0.5, 0.5, 0.5),
  });

  return pdfDoc.save();
}

// GET /api/documents/weight-slip/:productId — weight slip PDF
router.get('/weight-slip/:productId', async (req: AuthRequest, res: Response) => {
  const product = await prisma.product.findUnique({
    where: { id: req.params.productId },
    include: { seller: { select: { firstName: true, lastName: true, email: true } }, table: true },
  });
  if (!product) throw new AppError(404, 'Product not found');

  if (req.user!.role === 'SELLER' && product.sellerId !== req.user!.id)
    throw new AppError(403, 'Forbidden');

  const lines = [
    `Bag Number  : ${product.bagNumber}`,
    `Seller      : ${product.seller.firstName} ${product.seller.lastName}`,
    `Weight      : ${product.weightGrams} g`,
    `Grade       : ${product.grade || '-'}`,
    `Nest Type   : ${product.nestType || '-'}`,
    `Table No.   : ${product.table?.tableNumber || '-'}`,
    `Memo Price  : ${product.memoPrice ? Number(product.memoPrice).toLocaleString() + ' THB' : '-'}`,
    `Status      : ${product.status}`,
    '',
    '-- Market Stamp: Bird\'s Nest Auction Market --',
  ];

  const pdfBytes = await createBasicPDF('ใบชั่งน้ำหนัก / Weight Slip', lines);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="weight-slip-${product.bagNumber}.pdf"`);
  res.send(Buffer.from(pdfBytes));
});

// GET /api/documents/receipt/:transactionId — purchase receipt PDF
router.get('/receipt/:transactionId', async (req: AuthRequest, res: Response) => {
  const txn = await prisma.transaction.findUnique({
    where: { id: req.params.transactionId },
    include: {
      product: { select: { bagNumber: true, weightGrams: true, grade: true } },
    },
  });
  if (!txn) throw new AppError(404, 'Transaction not found');

  // Only buyer or seller of this txn, or admin
  if (!['ADMIN'].includes(req.user!.role)) {
    if (txn.buyerId !== req.user!.id && txn.sellerId !== req.user!.id)
      throw new AppError(403, 'Forbidden');
  }

  const isBuyer = txn.buyerId === req.user!.id || req.user!.role === 'ADMIN';

  const lines = isBuyer
    ? [
        `Receipt Type   : Purchase Receipt`,
        `Bag Number     : ${txn.product.bagNumber}`,
        `Weight         : ${txn.product.weightGrams} g`,
        `Grade          : ${txn.product.grade || '-'}`,
        `Sale Price     : ${Number(txn.salePrice).toLocaleString()} THB`,
        `Transaction ID : ${txn.id}`,
        `Status         : ${txn.status}`,
      ]
    : [
        `Receipt Type   : Seller Receipt`,
        `Bag Number     : ${txn.product.bagNumber}`,
        `Sale Price     : ${Number(txn.salePrice).toLocaleString()} THB`,
        `Service Fee 1% : -${Number(txn.serviceFee).toLocaleString()} THB`,
        `Net Amount     : ${Number(txn.netSellerAmount).toLocaleString()} THB`,
        `Transaction ID : ${txn.id}`,
        `Status         : ${txn.status}`,
      ];

  const pdfBytes = await createBasicPDF(
    isBuyer ? 'ใบเสร็จซื้อ / Purchase Receipt' : 'ใบเสร็จขาย / Seller Receipt',
    lines,
  );

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="receipt-${txn.id.slice(0, 8)}.pdf"`);
  res.send(Buffer.from(pdfBytes));
});

// GET /api/documents/winner-list/:sessionId — admin: winner list for a session
router.get('/winner-list/:sessionId', requireRole('ADMIN'), async (req: AuthRequest, res: Response) => {
  const session = await prisma.auctionSession.findUnique({ where: { id: req.params.sessionId } });
  if (!session) throw new AppError(404, 'Session not found');

  const transactions = await prisma.transaction.findMany({
    where: { product: { table: { sessionId: req.params.sessionId } } },
    include: {
      product: { select: { bagNumber: true, weightGrams: true, grade: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

  const lines = [
    `Session: ${session.name}`,
    `Date   : ${session.sessionDate.toLocaleDateString('th-TH')}`,
    '',
    ...transactions.map((t, i) =>
      `${i + 1}. Bag ${t.product.bagNumber} | ${Number(t.salePrice).toLocaleString()} THB | Buyer: ${t.buyerId.slice(0, 8)}`,
    ),
    '',
    `Total transactions: ${transactions.length}`,
    `Total value: ${transactions.reduce((s, t) => s + Number(t.salePrice), 0).toLocaleString()} THB`,
  ];

  const pdfBytes = await createBasicPDF('รายการชนะประมูล / Winner List', lines);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="winners-${req.params.sessionId.slice(0, 8)}.pdf"`);
  res.send(Buffer.from(pdfBytes));
});

export default router;
