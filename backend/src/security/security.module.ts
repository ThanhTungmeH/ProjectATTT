import { Module } from '@nestjs/common';
import { SecurityService } from './security.service.js';
import { SecurityGuard } from './security.guard.js';

@Module({
  providers: [SecurityService, SecurityGuard],
  exports: [SecurityService, SecurityGuard],
})
export class SecurityModule {}
