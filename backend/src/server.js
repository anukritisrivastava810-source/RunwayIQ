import app from './app.js';
import { env } from './config/env.js';
import { logger } from './utils/logger.js';
import prisma from './config/prisma.js';

const PORT = Number(env.port) || 8000;
const HOST = process.env.HOST || '::';

let server;
try {
  // Bind dual-stack (:: with ipv6Only: false) so both localhost IPv6 (::1) and IPv4 (127.0.0.1) connect immediately
  server = app.listen({ port: PORT, host: HOST, ipv6Only: false }, () => {
    logger.info(`Server is running on port ${PORT} (host ${HOST})`);
  });
} catch (err) {
  logger.warn(`Dual-stack bind failed (${err.message}); falling back to default port binding.`);
  server = app.listen(PORT, () => {
    logger.info(`Server is running on port ${PORT}`);
  });
}

server.on('error', (err) => {
  if ((err.code === 'EAFNOSUPPORT' || err.code === 'EADDRNOTAVAIL') && HOST === '::') {
    logger.warn(`IPv6 bind unavailable (${err.code}); binding 0.0.0.0:${PORT}`);
    server = app.listen(PORT, '0.0.0.0', () => {
      logger.info(`Server is running on 0.0.0.0:${PORT}`);
    });
  } else {
    logger.error(`Server error: ${err.message}`);
  }
});

const gracefulShutdown = async () => {
  logger.info('Shutting down gracefully...');
  await prisma.$disconnect();
  server.close(() => {
    logger.info('Server closed.');
    process.exit(0);
  });
};

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);
