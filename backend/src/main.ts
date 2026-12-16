import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { CustomLogger } from './logger/custom.logger.js';

async function bootstrap() {
  const customLogger = new CustomLogger();
  const app = await NestFactory.create(AppModule, {
    logger: customLogger,
  });

  // Cấu hình cookie-parser để xử lý HttpOnly Cookie cho JWT
  app.use(cookieParser());

  // Cấu hình CORS linh hoạt hỗ trợ truy cập qua IP mạng LAN (Wi-Fi) và credentials
  app.enableCors({
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'x-signature',
      'x-timestamp',
      'x-nonce',
      'x-enforce-security',
      'x-channel',
    ],
  });

  const port = parseInt(process.env.PORT ?? '3001', 10);
  // Lắng nghe trên 0.0.0.0 để tiếp nhận kết nối từ các máy tính khác trong mạng Wi-Fi/LAN
  await app.listen(port, '0.0.0.0');

  customLogger.log(
    `FINTECH ACTIVE DEFENSE BACKEND ĐANG KHỞI CHẠY TẠI: 0.0.0.0:${port} | Sẵn sàng nhận kết nối từ IP mạng LAN`,
    'BOOTSTRAP',
  );
}

await bootstrap();
