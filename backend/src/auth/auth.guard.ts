import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from './auth.service.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    // 1. Ưu tiên lấy token từ HttpOnly Cookie
    let token = request.cookies?.['admin_jwt'];

    // 2. Fallback lấy từ Header Authorization Bearer nếu gọi từ Swagger / Postman
    if (!token && request.headers.authorization) {
      const parts = request.headers.authorization.split(' ');
      if (parts.length === 2 && parts[0] === 'Bearer') {
        token = parts[1];
      }
    }

    if (!token) {
      throw new UnauthorizedException('Yêu cầu đăng nhập quản trị viên.');
    }

    const payload = await this.authService.verifyToken(token);
    request.user = payload;
    return true;
  }
}
