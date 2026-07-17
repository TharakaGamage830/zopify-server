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

  @OnEvent('user.registered')
  async handleUserRegistered(payload: { id: string; email: string; fullName: string }) {
    try {
      await this.notificationsQueue.add('send-email', {
        userId: payload.id,
        type: 'WELCOME',
        message: `Welcome to Zonify, ${payload.fullName}! Thank you for registering.`,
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
        message: `Your order #${payload.orderId} has been placed successfully. Total amount: $${payload.totalAmount}`,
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
        message: `You requested a password reset. Use this token to reset your password: ${payload.token}. It expires in 15 minutes.`,
      });
    } catch (e) {
      console.error('Error queueing password reset notification:', e);
    }
  }
}
