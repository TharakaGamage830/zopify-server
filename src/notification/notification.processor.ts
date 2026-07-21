import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { EmailService } from '../common/email/email.service.js';

@Processor('notifications')
export class NotificationProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationProcessor.name);

  constructor(
    private prisma: PrismaService,
    private emailService: EmailService,
  ) {
    super();
  }

  async process(job: Job<any, any, string>): Promise<any> {
    const { userId, type, message } = job.data;

    // Look up user email for sending
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, fullName: true },
    });

    if (user) {
      try {
        switch (type) {
          case 'WELCOME':
            await this.emailService.sendWelcomeEmail(user.email, user.fullName);
            break;
          case 'ORDER_CONFIRMATION': {
            const orderId = job.data.orderId || 'N/A';
            const totalAmount = job.data.totalAmount || 0;
            await this.emailService.sendOrderConfirmationEmail(
              user.email,
              user.fullName,
              orderId,
              totalAmount,
            );
            break;
          }
          case 'PASSWORD_RESET': {
            const token = job.data.resetToken || message;
            await this.emailService.sendPasswordResetEmail(
              user.email,
              user.fullName,
              token,
            );
            break;
          }
          default:
            // Generic email for other notification types
            await this.emailService.sendMail(
              user.email,
              `Zopify Notification: ${type}`,
              `<p>Hi ${user.fullName},</p><p>${message}</p>`,
            );
        }
      } catch (error) {
        this.logger.error(`Failed to send ${type} email to ${user.email}:`, error);
      }
    } else {
      this.logger.warn(`User not found for notification: ${userId}`);
    }

    // Record in-app notification in DB
    await this.prisma.notification.create({
      data: {
        userId,
        type,
        message,
        isRead: false,
      },
    });

    return { success: true };
  }
}
