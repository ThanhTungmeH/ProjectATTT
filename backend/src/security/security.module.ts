import { Module } from '@nestjs/common';
import { SecurityService } from './security.service.js';
import { SecurityGuard } from './security.guard.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import { RolesGuard } from './roles.guard.js';
import { RedisModule } from '../redis/redis.module.js';
import { GatewayModule } from '../gateway/gateway.module.js';
import { DatabaseModule } from '../database/database.module.js';

@Module({
  imports: [RedisModule, GatewayModule, DatabaseModule],
  providers: [SecurityService, SecurityGuard, RateLimitGuard, RolesGuard],
  exports: [SecurityService, SecurityGuard, RateLimitGuard, RolesGuard],
})
export class SecurityModule {}
