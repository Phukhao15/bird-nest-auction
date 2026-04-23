import 'dotenv/config';
import http from 'http';
import { app } from './app';
import { initSocket } from './socket';
import { logger } from './utils/logger';

const PORT = parseInt(process.env.PORT || '4000', 10);

const httpServer = http.createServer(app);
initSocket(httpServer);

httpServer.listen(PORT, () => {
  logger.info(`🚀 Bird-Nest Auction Server running on port ${PORT}`);
  logger.info(`   Environment: ${process.env.NODE_ENV || 'development'}`);
});

process.on('unhandledRejection', (err) => {
  logger.error('Unhandled rejection:', err);
  process.exit(1);
});
