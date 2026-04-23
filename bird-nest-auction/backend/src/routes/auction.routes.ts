import { Router, Response } from 'express';
import { authenticate, requireRole, AuthRequest } from '../middleware/auth.middleware';
import { prisma } from '../utils/prisma';
import { closeTable } from '../services/auction.service';
import { emitTableStatus, emitTableTimer } from '../socket';
import { AppError } from '../middleware/error.middleware';

const router = Router();
router.use(authenticate);

// ── Sessions ──

// GET /api/auctions/sessions
router.get('/sessions', async (_req, res: Response) => {
  const sessions = await prisma.auctionSession.findMany({
    include: {
      tables: {
        include: { _count: { select: { products: true } } },
      },
    },
    orderBy: { sessionDate: 'desc' },
  });
  res.json(sessions);
});

// POST /api/auctions/sessions — Admin creates session
router.post('/sessions', requireRole('ADMIN'), async (req: AuthRequest, res: Response) => {
  const { name, sessionDate, notes } = req.body;
  const session = await prisma.auctionSession.create({ data: { name, sessionDate: new Date(sessionDate), notes } });
  res.status(201).json(session);
});

// PATCH /api/auctions/sessions/:id/status — Admin changes session status
router.patch('/sessions/:id/status', requireRole('ADMIN'), async (req: AuthRequest, res: Response) => {
  const { status } = req.body;
  const session = await prisma.auctionSession.update({
    where: { id: req.params.id },
    data: { status },
  });
  res.json(session);
});

// ── Tables ──

// GET /api/auctions/sessions/:sessionId/tables
router.get('/sessions/:sessionId/tables', async (req, res: Response) => {
  const tables = await prisma.auctionTable.findMany({
    where: { sessionId: req.params.sessionId },
    include: {
      products: {
        include: { scoring: true },
        orderBy: { bagNumber: 'asc' },
      },
    },
    orderBy: { tableNumber: 'asc' },
  });
  res.json(tables);
});

// POST /api/auctions/sessions/:sessionId/tables — Admin creates a table
router.post('/sessions/:sessionId/tables', requireRole('ADMIN'), async (req: AuthRequest, res: Response) => {
  const { tableNumber, closeAt, maxBidTime } = req.body;
  const table = await prisma.auctionTable.create({
    data: {
      sessionId: req.params.sessionId,
      tableNumber: parseInt(tableNumber),
      closeAt: closeAt ? new Date(closeAt) : undefined,
      maxBidTime: maxBidTime ? parseInt(maxBidTime) : undefined,
    },
  });
  res.status(201).json(table);
});

// POST /api/auctions/tables/:id/open — Admin opens a table
router.post('/tables/:id/open', requireRole('ADMIN'), async (req: AuthRequest, res: Response) => {
  const table = await prisma.auctionTable.update({
    where: { id: req.params.id },
    data: { status: 'OPEN', openAt: new Date() },
    include: { products: true },
  });

  // Activate all pending products on this table
  await prisma.product.updateMany({
    where: { tableId: req.params.id, status: 'PENDING' },
    data: { status: 'ACTIVE' },
  });

  emitTableStatus(req.params.id, 'OPEN');

  // Start timer countdown if closeAt is set
  if (table.closeAt) {
    const totalSeconds = Math.floor((table.closeAt.getTime() - Date.now()) / 1000);
    scheduleTableClose(req.params.id, totalSeconds);
  }

  res.json(table);
});

// POST /api/auctions/tables/:id/close — Admin manually closes a table
router.post('/tables/:id/close', requireRole('ADMIN'), async (req: AuthRequest, res: Response) => {
  await closeTable(req.params.id);
  emitTableStatus(req.params.id, 'CLOSED', new Date());
  const table = await prisma.auctionTable.findUnique({ where: { id: req.params.id } });
  res.json(table);
});

// GET /api/auctions/tables/:id — single table info
router.get('/tables/:id', async (req, res: Response) => {
  const table = await prisma.auctionTable.findUnique({
    where: { id: req.params.id },
    include: {
      products: {
        include: { scoring: true },
        orderBy: { bagNumber: 'asc' },
      },
      session: true,
    },
  });
  if (!table) throw new AppError(404, 'Table not found');
  res.json(table);
});

// ── Timer scheduler ──
function scheduleTableClose(tableId: string, totalSeconds: number) {
  let secondsLeft = totalSeconds;
  const interval = setInterval(async () => {
    secondsLeft -= 1;
    emitTableTimer(tableId, secondsLeft);

    if (secondsLeft <= 0) {
      clearInterval(interval);
      try {
        await closeTable(tableId);
        emitTableStatus(tableId, 'CLOSED', new Date());
      } catch (err) {
        console.error('Auto-close error:', err);
      }
    }
  }, 1000);
}

export default router;
