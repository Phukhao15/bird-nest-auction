import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import { rateLimit } from 'express-rate-limit';

import authRoutes from './routes/auth.routes';
import userRoutes from './routes/user.routes';
import auctionRoutes from './routes/auction.routes';
import productRoutes from './routes/product.routes';
import bidRoutes from './routes/bid.routes';
import adminRoutes from './routes/admin.routes';
import expertRoutes from './routes/expert.routes';
import paymentRoutes from './routes/payment.routes';
import documentRoutes from './routes/document.routes';

import { errorHandler } from './middleware/error.middleware';
import { logger } from './utils/logger';

export const app = express();

// ── Security ──
app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
}));

// ── Parsing ──
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(compression());

// ── Logging ──
app.use(morgan('combined', { stream: { write: (msg) => logger.info(msg.trim()) } }));

// ── Rate limiting ──
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  message: { error: 'Too many requests. Please try again later.' },
});
app.use('/api', limiter);

// ── Health check ──
app.get('/health', (_req, res) => res.json({ status: 'ok', ts: new Date() }));

// ── Routes ──
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/auctions', auctionRoutes);
app.use('/api/products', productRoutes);
app.use('/api/bids', bidRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/expert', expertRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/documents', documentRoutes);

// ── Static uploads ──
app.use('/uploads', express.static(process.env.UPLOAD_DIR || './uploads'));

// ── Error handler ──
app.use(errorHandler);

export default app;
