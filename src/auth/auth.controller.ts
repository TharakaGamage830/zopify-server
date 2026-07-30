import { Controller, Get, Post, Body, HttpCode, HttpStatus, UseGuards, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard } from '@nestjs/passport';
import type { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { GetUser } from './decorators/get-user.decorator';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { PasswordResetRequestDto } from './dto/password-reset-request.dto';
import { PasswordResetDto } from './dto/password-reset.dto';

@Throttle({ default: { limit: 10, ttl: 60000 } })
@Controller('api/v1/auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) { }

  @Get('google')
  @UseGuards(AuthGuard('google'))
  async googleAuth() {
    // Guard initiates redirect to Google OAuth 2.0 consent screen
  }

  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  async googleAuthCallback(@Req() req: any, @Res() res: Response) {
    const googleProfile = req.user;
    const tokens = await this.authService.findOrCreateGoogleUser(googleProfile);

    const isProd = process.env.NODE_ENV === 'production';
    const rawFrontendUrl = this.configService.get<string>('FRONTEND_URL') || 'http://localhost:4000';
    const origins = rawFrontendUrl.split(',').map((u) => u.trim());
    const targetUrl = origins.find((u) => u.includes(':4000')) || origins[0] || 'http://localhost:4000';

    // Issue session via httpOnly cookies
    res.cookie('token', tokens.accessToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.cookie('refreshToken', tokens.refreshToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.redirect(targetUrl);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  getMe(@GetUser() user: any) {
    return user;
  }

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('register-otp-request')
  @HttpCode(HttpStatus.OK)
  requestRegisterOtp(@Body() dto: RegisterDto) {
    return this.authService.requestRegisterOtp(dto);
  }

  @Post('register-otp-verify')
  @HttpCode(HttpStatus.OK)
  verifyRegisterOtp(@Body() dto: { email: string; code: string; fullName: string; password: string }) {
    return this.authService.verifyRegisterOtp(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(@Body() dto: RefreshDto) {
    return this.authService.logout(dto.refreshToken);
  }

  @Post('password-reset-request')
  @HttpCode(HttpStatus.OK)
  requestReset(@Body() dto: PasswordResetRequestDto) {
    return this.authService.requestForgotPasswordOtp(dto.email);
  }

  @Post('password-reset-otp-request')
  @HttpCode(HttpStatus.OK)
  requestForgotPasswordOtp(@Body() dto: { email: string }) {
    return this.authService.requestForgotPasswordOtp(dto.email);
  }

  @Post('password-reset-otp-verify')
  @HttpCode(HttpStatus.OK)
  verifyForgotPasswordOtp(@Body() dto: { email: string; code: string; newPassword: string }) {
    return this.authService.verifyForgotPasswordOtp(dto);
  }

  @Post('password-reset')
  @HttpCode(HttpStatus.OK)
  resetPassword(@Body() dto: PasswordResetDto) {
    return this.authService.resetPassword(dto);
  }
}
