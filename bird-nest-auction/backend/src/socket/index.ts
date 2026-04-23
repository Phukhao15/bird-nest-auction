/**
 * Socket.io Real-time Engine
 *
 * Rooms:
 *   session:{sessionId}    — all participants in a session
 *   table:{tableId}        — all participants at a table
 *   product:{productId}    — per-product updates
 *   user:{userId}          — private channel per user
 *   admin                  — admin-only channel (anomaly alerts etc.)
 *
 * Events (server → client):
 *   bid:update       { productId, isWinning, rank, totalBids }
 *   product:status   { productId, status, finalPrice? }
 *   table:status     { tableId, status, closedAt? }
 *   anomaly:alert    { productId, buyerId, amount }  [admin room]
 *   timer:tick       { tableId, secondsLeft }
 *   notification     { title, message, type }
 *
 * Events (client → server):
 *   bid:place        { productId, amount }
 *   bid:bulk         [{ productId, amount }]
 *   subscribe:product { productId }
 *   subscribe:table  { tableId }
 */

import { Server as HttpServer } from 'http';
import { Server as SocketServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { placeBid, bulkFightBack, getBidSummary } from '../services/auction.service';
import { logger } from '../utils/logger';

interface AuthSocket extends Socket {
  userId?: string;
  userRole?: Role;
  userName?: string;
}

let io: SocketServer;

export function getIO(): SocketServer {
  if (!io) throw new Error('Socket.io not initialised');
  return io;
}

export function initSocket(server: HttpServer): void {
  io = new SocketServer(server, {
    cors: {
      origin: process.env.FRONTEND_URL || 'http://localhost:3000',
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  // ── Authentication middleware ──
  io.use((socket: AuthSocket, next) => {
    const token = socket.handshake.auth.token || socket.handshake.headers['authorization'];
    if (!token) return next(new Error('Unauthorized'));
    try {
      const decoded = jwt.verify(token.replace('Bearer ', ''), process.env.JWT_SECRET!) as {
        id: string; role: Role; firstName: string; lastName: string;
      };
      socket.userId = decoded.id;
      socket.userRole = decoded.role;
      socket.userName = `${decoded.firstName} ${decoded.lastName}`;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket: AuthSocket) => {
    logger.debug(`🔌 WS connected: ${socket.userId} (${socket.userRole})`);

    // Join private user room
    socket.join(`user:${socket.userId}`);

    // Admin joins admin room
    if (socket.userRole === 'ADMIN') {
      socket.join('admin');
    }

    // ── Subscribe to table ──
    socket.on('subscribe:table', ({ tableId }: { tableId: string }) => {
      socket.join(`table:${tableId}`);
      logger.debug(`${socket.userId} joined table:${tableId}`);
    });

    // ── Subscribe to product ──
    socket.on('subscribe:product', ({ productId }: { productId: string }) => {
      socket.join(`product:${productId}`);
    });

    // ── Place a bid ──
    socket.on('bid:place', async ({ productId, amount }: { productId: string; amount: number }) => {
      try {
        if (!socket.userId) return;

        const result = await placeBid(productId, socket.userId, amount);

        // Notify the bidder privately
        socket.emit('bid:placed', {
          productId,
          amount,
          isWinning: result.isWinning,
          status: result.status,
        });

        // Broadcast to all in this product room
        const summary = await getBidSummary(productId);

        // Seller sees 1st & 2nd price + diff
        io.to(`product:${productId}`).emit('bid:update', {
          productId,
          ...summary,
        });

        // Notify buyer of their status (blue/red)
        io.to(`user:${socket.userId}`).emit('bid:status', {
          productId,
          isWinning: result.isWinning,
        });

        // Anomaly alert to admin
        if (result.status === 'ANOMALY') {
          io.to('admin').emit('anomaly:alert', {
            productId,
            buyerId: socket.userId,
            buyerName: socket.userName,
            amount,
          });
        }
      } catch (err) {
        socket.emit('bid:error', { productId, message: (err as Error).message });
      }
    });

    // ── Bulk fight-back ──
    socket.on('bid:bulk', async (bids: Array<{ productId: string; amount: number }>) => {
      if (!socket.userId) return;
      const results = await bulkFightBack(socket.userId, bids);

      // Notify bidder
      socket.emit('bid:bulk:result', results);

      // Broadcast updates for each product
      for (const { productId } of bids) {
        const summary = await getBidSummary(productId);
        io.to(`product:${productId}`).emit('bid:update', { productId, ...summary });
        io.to(`user:${socket.userId}`).emit('bid:status', {
          productId,
          isWinning: results.find((r) => r.productId === productId)?.result === 'OK',
        });
      }
    });

    socket.on('disconnect', () => {
      logger.debug(`🔌 WS disconnected: ${socket.userId}`);
    });
  });

  logger.info('✅ Socket.io initialised');
}

// ── Helpers for routes to emit events ──

export function emitTableStatus(tableId: string, status: string, closedAt?: Date) {
  getIO().to(`table:${tableId}`).emit('table:status', { tableId, status, closedAt });
}

export function emitProductStatus(
  productId: string,
  status: string,
  finalPrice?: number,
) {
  getIO().to(`product:${productId}`).emit('product:status', { productId, status, finalPrice });
}

export function emitTableTimer(tableId: string, secondsLeft: number) {
  getIO().to(`table:${tableId}`).emit('timer:tick', { tableId, secondsLeft });
}

export function emitNotification(userId: string, title: string, message: string, type: string) {
  getIO().to(`user:${userId}`).emit('notification', { title, message, type });
}
