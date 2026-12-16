import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DatabaseModule } from './database/database.module.js';
import { RedisModule } from './redis/redis.module.js';
import { GatewayModule } from './gateway/gateway.module.js';
import { SecurityModule } from './security/security.module.js';
import { RatesModule } from './rates/rates.module.js';
import { AuthModule } from './auth/auth.module.js';
import { MailModule } from './mail/mail.module.js';

@Module({
  imports: [
    DatabaseModule,
    RedisModule,
    GatewayModule,
    SecurityModule,
    RatesModule,
    AuthModule,
    MailModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
