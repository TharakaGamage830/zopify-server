import { Injectable, UnauthorizedException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma/prisma.service';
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
  ) {
    this.jwtSecret = this.configService.get<string>('JWT_SECRET') || 'zonify-super-secret-jwt-key';
    this.jwtRefreshSecret = this.configService.get<string>('JWT_REFRESH_SECRET') || 'zonify-super-secret-jwt-refresh-key';
  }

  private hashRefreshToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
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

    // Emit event for optional modules (Notification, Loyalty)
    this.eventEmitter.emit('user.registered', {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
    });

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

    // Hash refresh token for DB storage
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

      // Delete the used refresh token (rotation)
      await this.prisma.refreshToken.delete({
        where: { id: storedToken.id },
      });

      // Get updated user profile info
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

  async requestPasswordReset(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email },
    });
    if (!user) {
      // Return success to avoid user enumeration
      return { success: true };
    }

    const resetToken = this.jwtService.sign(
      { sub: user.id, email: user.email, type: 'reset' },
      { secret: this.jwtSecret, expiresIn: '15m' },
    );

    // Emit event to send email via Notification module
    this.eventEmitter.emit('auth.password-reset-requested', {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
      },
      token: resetToken,
    });

    return { success: true };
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

      // Revoke all refresh tokens for this user as password has changed
      await this.prisma.refreshToken.deleteMany({
        where: { userId: payload.sub },
      });

      return { success: true };
    } catch (e) {
      throw new UnauthorizedException('Invalid or expired reset token');
    }
  }
}
