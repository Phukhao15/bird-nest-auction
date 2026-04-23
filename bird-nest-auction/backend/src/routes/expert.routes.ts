import { Router, Response } from 'express';
import { authenticate, requireRole, AuthRequest } from '../middleware/auth.middleware';
import { prisma } from '../utils/prisma';
import { AppError } from '../middleware/error.middleware';

const router = Router();
router.use(authenticate, requireRole('EXPERT', 'ADMIN'));

// GET /api/expert/pending — products awaiting scoring
router.get('/pending', async (_req, res: Response) => {
  const products = await prisma.product.findMany({
    where: { scoring: null, status: { in: ['PENDING', 'ACTIVE'] } },
    include: {
      seller: { select: { firstName: true, lastName: true } },
      table: { select: { tableNumber: true } },
    },
  });
  res.json(products);
});

// POST /api/expert/score — submit scoring for a product
router.post('/score', async (req: AuthRequest, res: Response) => {
  const {
    productId,
    gradeScore,
    colorScore,
    cleanlinessScore,
    moistureScore,
    gradeLabel,
    recommendation,
    mediaUrl,
  } = req.body;

  if (!productId) throw new AppError(400, 'productId required');

  const overallScore = Math.round(
    (Number(gradeScore) + Number(colorScore) + Number(cleanlinessScore) + Number(moistureScore)) / 4,
  );

  const scoring = await prisma.expertScoring.upsert({
    where: { productId },
    update: {
      gradeScore: Number(gradeScore),
      colorScore: Number(colorScore),
      cleanlinessScore: Number(cleanlinessScore),
      moistureScore: Number(moistureScore),
      overallScore,
      gradeLabel,
      recommendation,
      mediaUrl,
    },
    create: {
      productId,
      expertId: req.user!.id,
      gradeScore: Number(gradeScore),
      colorScore: Number(colorScore),
      cleanlinessScore: Number(cleanlinessScore),
      moistureScore: Number(moistureScore),
      overallScore,
      gradeLabel,
      recommendation,
      mediaUrl,
    },
  });

  // Also update product grade
  if (gradeLabel) {
    await prisma.product.update({ where: { id: productId }, data: { grade: gradeLabel } });
  }

  res.status(201).json(scoring);
});

// GET /api/expert/scored — completed scorings
router.get('/scored', async (req: AuthRequest, res: Response) => {
  const where = req.user!.role === 'EXPERT' ? { expertId: req.user!.id } : {};
  const scorings = await prisma.expertScoring.findMany({
    where,
    include: { product: { select: { bagNumber: true, grade: true, weightGrams: true } } },
    orderBy: { createdAt: 'desc' },
  });
  res.json(scorings);
});

export default router;
