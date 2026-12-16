import { Module } from '@nestjs/common';
import { RatesController } from './rates.controller.js';
import { RatesService } from './rates.service.js';
import { SecurityModule } from '../security/security.module.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({
  imports: [SecurityModule, AuthModule],
  controllers: [RatesController],
  providers: [RatesService],
  exports: [RatesService],
})
export class RatesModule {}
