import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class NotificationService {
  constructor(
    private prisma: PrismaService,
    @InjectQueue('notifications') private readonly notificationsQueue: Queue,
  ) {}

  async getNotifications(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async markAsRead(userId: string, notificationId: string) {
    const notification = await this.prisma.notification.findUnique({
      where: { id: notificationId },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found');
    }

    if (notification.userId !== userId) {
      throw new ForbiddenException('Not authorized to access this notification');
    }

    return this.prisma.notification.update({
      where: { id: notificationId },
      data: { isRead: true },
    });
  }

  async getBroadcasts() {
    return this.prisma.broadcast.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async createBroadcast(dto: {
    title: string;
    message: string;
    type?: string;
    targetAudience?: string;
    targetAudienceLabel?: string;
    scheduledAt?: string;
  }) {
    const users = await this.prisma.user.findMany({
      select: { id: true },
    });

    const recipientCount = users.length;

    const broadcast = await this.prisma.broadcast.create({
      data: {
        title: dto.title,
        message: dto.message,
        type: dto.type || 'promo',
        targetAudience: dto.targetAudience || 'all',
        targetAudienceLabel: dto.targetAudienceLabel || `All Registered Users (${recipientCount} users)`,
        scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : null,
        status: dto.scheduledAt ? 'scheduled' : 'sent',
        recipientCount,
      },
    });

    // Create Notification records in database for all users
    if (!dto.scheduledAt && users.length > 0) {
      await this.prisma.notification.createMany({
        data: users.map((u) => ({
          userId: u.id,
          type: (dto.type || 'promo').toUpperCase(),
          message: `${dto.title}: ${dto.message}`,
        })),
      });
    }

    return broadcast;
  }

  async deleteBroadcast(id: string) {
    return this.prisma.broadcast.delete({
      where: { id },
    });
  }

  @OnEvent('user.registered')
  async handleUserRegistered(payload: { id: string; email: string; fullName: string }) {
    try {
      await this.notificationsQueue.add('send-email', {
        userId: payload.id,
        type: 'WELCOME',
        message: `Welcome to Zopify, ${payload.fullName}! Thank you for registering.`,
      });
    } catch (e) {
      console.error('Error queueing welcome notification:', e);
    }
  }

  @OnEvent('order.completed')
  async handleOrderCompleted(payload: { orderId: string; userId: string; totalAmount: number }) {
    try {
      await this.notificationsQueue.add('send-email', {
        userId: payload.userId,
        type: 'ORDER_CONFIRMATION',
        orderId: payload.orderId,
        totalAmount: payload.totalAmount,
        message: `Your order #${payload.orderId.substring(0, 8).toUpperCase()} has been placed successfully. Total: Rs. ${payload.totalAmount}`,
      });
    } catch (e) {
      console.error('Error queueing order confirmation notification:', e);
    }
  }

  @OnEvent('auth.password-reset-requested')
  async handlePasswordResetRequested(payload: { user: { id: string; email: string; fullName: string }; token: string }) {
    try {
      await this.notificationsQueue.add('send-email', {
        userId: payload.user.id,
        type: 'PASSWORD_RESET',
        resetToken: payload.token,
        message: `You requested a password reset. Use this token to reset your password: ${payload.token}. It expires in 15 minutes.`,
      });
    } catch (e) {
      console.error('Error queueing password reset notification:', e);
    }
  }
}
