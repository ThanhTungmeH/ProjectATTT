import { Module, Global } from '@nestjs/common';
import { AlertGateway } from './alert.gateway.js';

@Global()
@Module({
  providers: [AlertGateway],
  exports: [AlertGateway],
})
export class GatewayModule {}
