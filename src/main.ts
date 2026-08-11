import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';
import cookieParser from 'cookie-parser';
import * as net from 'net';
import * as path from 'path';
import * as fs from 'fs';

async function checkTcpConnection(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(1500);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

async function bootstrap() {
  // Disables the verbose default Nest resolver/router logging
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn'],
  });

  app.set('trust proxy', true);
  app.use(cookieParser());

  const allowedOrigins = process.env.FRONTEND_URL
    ? process.env.FRONTEND_URL.split(',').map((url) => url.trim())
    : ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:4000'];

  app.enableCors({
    origin: (origin, callback) => {
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        allowedOrigins.includes('*') ||
        /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
      ) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
  });


  // Serve static upload directory for product images and avatars
  const customUploadsDir = process.env.LOCAL_UPLOADS_DIR || 'uploads';
  const uploadsDir = path.isAbsolute(customUploadsDir)
    ? customUploadsDir
    : path.resolve(process.cwd(), customUploadsDir);
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  app.useStaticAssets(uploadsDir, { prefix: '/uploads' });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
  await app.listen(port, '0.0.0.0');

  const serverUrl = process.env.SERVER_URL || process.env.APP_URL || `http://localhost:${port}`;

  console.log('\n==================================================');
  console.log('🚀 Zopify Backend Server successfully started!');
  console.log('==================================================');

  // Verify PostgreSQL (Prisma)
  try {
    const prisma = app.get(PrismaService);
    await prisma.$queryRaw`SELECT 1`;
    console.log('💚 Database Connection: SUCCESS (Connected to PostgreSQL)');
  } catch (error) {
    console.log('💔 Database Connection: FAILED (Cannot query PostgreSQL)');
  }

  // Verify Redis if notifications are enabled
  if (process.env.ENABLE_NOTIFICATION === 'true') {
    const redisHost = process.env.REDIS_HOST || 'localhost';
    const redisPort = process.env.REDIS_PORT ? parseInt(process.env.REDIS_PORT, 10) : 6379;
    const isRedisConnected = await checkTcpConnection(redisHost, redisPort);
    if (isRedisConnected) {
      console.log(`💚 Redis Connection: SUCCESS (Connected to ${redisHost}:${redisPort})`);
    } else {
      console.log(`💔 Redis Connection: FAILED (Cannot connect to ${redisHost}:${redisPort})`);
    }
  } else {
    console.log('⚙️  Redis Service: DISABLED (ENABLE_NOTIFICATION is false)');
  }

  console.log(`👉 Server running on: ${serverUrl}`);
  console.log(`👉 Health check link: ${serverUrl}/health`);
  console.log('==================================================\n');
}
bootstrap();
