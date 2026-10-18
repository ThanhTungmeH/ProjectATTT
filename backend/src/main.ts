import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const logger = new Logger('FintechBackend');
  const app = await NestFactory.create(AppModule);

  // Cấu hình cookie-parser để xử lý HttpOnly Cookie cho JWT
  app.use(cookieParser());

  // Cấu hình CORS an toàn hỗ trợ credentials cho Next.js Frontend
  app.enableCors({
    origin: ['http://localhost:3000', 'http://127.0.0.1:3000'],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'x-signature',
      'x-timestamp',
      'x-nonce',
      'x-enforce-security',
    ],
  });

  const port = process.env.PORT ?? 3001;
  await app.listen(port);

  logger.log(`=======================================================`);
  logger.log(`🚀 FINTECH SECURITY BACKEND ĐANG CHẠY TẠI CỔNG: ${port}`);
  logger.log(`📡 URL API: http://localhost:${port}`);
  logger.log(`🛡️  Endpoint Sync: POST http://localhost:${port}/api/rates/sync`);
  logger.log(`🔐 Endpoint Auth: POST http://localhost:${port}/api/auth/login`);
  logger.log(`=======================================================`);
}

await bootstrap();
