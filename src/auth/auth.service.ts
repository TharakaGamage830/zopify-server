import { Injectable, UnauthorizedException, ConflictException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../common/email/email.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { PasswordResetDto } from './dto/password-reset.dto';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';

@Injectable()
export class AuthService {
  private jwtSecret: string;
  private jwtRefreshSecret: string;

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private eventEmitter: EventEmitter2,
    private emailService: EmailService,
  ) {
    this.jwtSecret = this.configService.get<string>('JWT_SECRET') || 'zonify-super-secret-jwt-key';
    this.jwtRefreshSecret = this.configService.get<string>('JWT_REFRESH_SECRET') || 'zonify-super-secret-jwt-refresh-key';
  }

  private hashRefreshToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private generateOtpCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  /**
   * Request OTP code for registration
   */
  async requestRegisterOtp(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const otpCode = this.generateOtpCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Delete any old registration OTP for this email
    await this.prisma.otp.deleteMany({
      where: { email: dto.email, type: 'REGISTER' },
    });

    await this.prisma.otp.create({
      data: {
        email: dto.email,
        code: otpCode,
        type: 'REGISTER',
        expiresAt,
      },
    });

    // Send registration OTP email
    await this.emailService.sendRegistrationOtpEmail(dto.email, dto.fullName, otpCode);

    return {
      success: true,
      message: 'OTP verification code sent to your email address.',
    };
  }

  /**
   * Verify registration OTP and create user
   */
  async verifyRegisterOtp(dto: { email: string; code: string; fullName: string; password: string }) {
    const otpRecord = await this.prisma.otp.findFirst({
      where: {
        email: dto.email,
        code: dto.code,
        type: 'REGISTER',
        expiresAt: { gt: new Date() },
      },
    });

    if (!otpRecord) {
      throw new BadRequestException('Invalid or expired OTP verification code');
    }

    // Check existing email again to be safe
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash,
        fullName: dto.fullName,
        role: 'customer',
      },
    });

    // Clean up OTP record
    await this.prisma.otp.deleteMany({
      where: { email: dto.email, type: 'REGISTER' },
    });

    // Emit user registered event & send welcome email
    this.eventEmitter.emit('user.registered', {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
    });
    await this.emailService.sendWelcomeEmail(user.email, user.fullName);

    return this.generateTokens(user.id, user.email, user.role, user.fullName);
  }

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash,
        fullName: dto.fullName,
        role: 'customer',
      },
    });

    this.eventEmitter.emit('user.registered', {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
    });
    await this.emailService.sendWelcomeEmail(user.email, user.fullName);

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
    };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.passwordHash) {
      throw new UnauthorizedException('Please sign in using Google for this account');
    }

    const matches = await bcrypt.compare(dto.password, user.passwordHash);
    if (!matches) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.generateTokens(user.id, user.email, user.role, user.fullName);
  }


  async generateTokens(userId: string, email: string, role: string, fullName: string) {
    const payload = { sub: userId, email, role };
    const accessToken = this.jwtService.sign(payload, {
      secret: this.jwtSecret,
      expiresIn: '15m',
    });

    const refreshToken = this.jwtService.sign(payload, {
      secret: this.jwtRefreshSecret,
      expiresIn: '7d',
    });

    const tokenHash = this.hashRefreshToken(refreshToken);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: userId,
        email,
        fullName,
        role,
      },
    };
  }

  async refresh(refreshTokenStr: string) {
    try {
      const payload = this.jwtService.verify(refreshTokenStr, {
        secret: this.jwtRefreshSecret,
      });

      const tokenHash = this.hashRefreshToken(refreshTokenStr);
      const storedToken = await this.prisma.refreshToken.findFirst({
        where: {
          tokenHash,
          userId: payload.sub,
          expiresAt: { gt: new Date() },
        },
      });

      if (!storedToken) {
        throw new UnauthorizedException('Invalid or expired refresh token');
      }

      await this.prisma.refreshToken.delete({
        where: { id: storedToken.id },
      });

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
      });
      if (!user || !user.isActive) {
        throw new UnauthorizedException('User is inactive or deleted');
      }

      return this.generateTokens(user.id, user.email, user.role, user.fullName);
    } catch (e) {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  async logout(refreshTokenStr: string) {
    const tokenHash = this.hashRefreshToken(refreshTokenStr);
    await this.prisma.refreshToken.deleteMany({
      where: { tokenHash },
    });
    return { success: true };
  }

  /**
   * Request OTP code for forgot password
   */
  async requestForgotPasswordOtp(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email },
    });
    if (!user) {
      return { success: true, message: 'If an account exists with this email, an OTP code has been sent.' };
    }

    const otpCode = this.generateOtpCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    await this.prisma.otp.deleteMany({
      where: { email, type: 'FORGOT_PASSWORD' },
    });

    await this.prisma.otp.create({
      data: {
        email,
        code: otpCode,
        type: 'FORGOT_PASSWORD',
        expiresAt,
      },
    });

    await this.emailService.sendForgotPasswordOtpEmail(email, user.fullName, otpCode);

    return { success: true, message: 'Password reset OTP code sent to your email.' };
  }

  /**
   * Verify forgot password OTP and update password
   */
  async verifyForgotPasswordOtp(dto: { email: string; code: string; newPassword: string }) {
    const otpRecord = await this.prisma.otp.findFirst({
      where: {
        email: dto.email,
        code: dto.code,
        type: 'FORGOT_PASSWORD',
        expiresAt: { gt: new Date() },
      },
    });

    if (!otpRecord) {
      throw new BadRequestException('Invalid or expired OTP code');
    }

    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (!user) {
      throw new BadRequestException('User account not found');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    // Invalidate refresh tokens
    await this.prisma.refreshToken.deleteMany({
      where: { userId: user.id },
    });

    // Delete used OTP
    await this.prisma.otp.deleteMany({
      where: { email: dto.email, type: 'FORGOT_PASSWORD' },
    });

    return { success: true, message: 'Password reset successful. You can now log in with your new password.' };
  }

  async requestPasswordReset(email: string) {
    return this.requestForgotPasswordOtp(email);
  }

  /**
   * Google OAuth 2.0 Sign-In & User Auto-Creation
   */
  async findOrCreateGoogleUser(profile: {
    googleId?: string;
    email: string;
    fullName: string;
    avatarUrl?: string;
  }) {
    if (!profile.email) {
      throw new BadRequestException('Google account email is required');
    }

    const googleId = profile.googleId || `google_${profile.email}`;
    const fullName = profile.fullName || profile.email.split('@')[0];

    // Find existing user by googleId or email
    let user = await this.prisma.user.findFirst({
      where: {
        OR: [{ googleId }, { email: profile.email }],
      },
    });

    if (!user) {
      // First-time signup case: Create new user record
      user = await this.prisma.user.create({
        data: {
          email: profile.email,
          fullName,
          googleId,
          avatarUrl: profile.avatarUrl || null,
          role: 'customer',
        },
      });

      this.eventEmitter.emit('user.registered', {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
      });
      await this.emailService.sendWelcomeEmail(user.email, user.fullName);
    } else {
      // Returning-user case: Update googleId / avatarUrl if missing
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: {
          googleId: user.googleId || googleId,
          avatarUrl: user.avatarUrl || profile.avatarUrl || null,
        },
      });
    }

    return this.generateTokens(user.id, user.email, user.role, user.fullName);
  }

  async googleLogin(dto: any) {
    return this.findOrCreateGoogleUser(dto);
  }


  async resetPassword(dto: PasswordResetDto) {
    try {
      const payload = this.jwtService.verify(dto.token, {
        secret: this.jwtSecret,
      });

      if (payload.type !== 'reset') {
        throw new UnauthorizedException('Invalid reset token');
      }

      const passwordHash = await bcrypt.hash(dto.newPassword, 10);
      await this.prisma.user.update({
        where: { id: payload.sub },
        data: { passwordHash },
      });

      await this.prisma.refreshToken.deleteMany({
        where: { userId: payload.sub },
      });

      return { success: true };
    } catch (e) {
      throw new UnauthorizedException('Invalid or expired reset token');
    }
  }
}


