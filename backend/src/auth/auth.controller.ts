import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  Req,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { AuthGuard } from './auth.guard.js';

@Controller('api/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(
    @Body() body: { username: string; password: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = this.authService.login(body.username, body.password);

    // Lưu JWT trong HttpOnly Cookie để chống tấn công XSS đánh cắp phiên
    res.cookie('admin_jwt', result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 2 * 60 * 60 * 1000, // 2 giờ
      path: '/',
    });

    return {
      success: true,
      message: 'Đăng nhập thành công (Token được bảo vệ trong HttpOnly Cookie).',
      user: result.user,
      token: result.token, // Cung cấp token để hỗ trợ cả Authorization Header nếu cần test mitmproxy
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    let token = req.cookies?.['admin_jwt'];
    if (!token && req.headers.authorization) {
      const parts = req.headers.authorization.split(' ');
      if (parts.length === 2 && parts[0] === 'Bearer') {
        token = parts[1];
      }
    }

    if (token) {
      await this.authService.logout(token);
    }

    // Xóa cookie khỏi trình duyệt
    res.clearCookie('admin_jwt', { path: '/' });

    return {
      success: true,
      message: 'Đăng xuất thành công. Token đã được thu hồi và đưa vào Redis Blacklist.',
    };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  getProfile(@Req() req: any) {
    return {
      success: true,
      user: req.user,
    };
  }

  /**
   * Endpoint cập nhật thông tin tài khoản:
   * Điểm phơi bày và kiểm thử lỗ hổng BOLA (sửa user khác) / BFLA (sửa role).
   */
  @Patch('profile')
  @UseGuards(AuthGuard)
  async updateProfile(@Req() req: any, @Body() body: any) {
    const result = await this.authService.updateProfile(req.user, body, req.ip);
    return result;
  }
}
