import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';

@Processor('notifications')
export class NotificationProcessor extends WorkerHost {
  constructor(private prisma: PrismaService) {
    super();
  }

  async process(job: Job<any, any, string>): Promise<any> {
    const { userId, type, message } = job.data;

    // Simulate sending email
    console.log(`\n==================================================`);
    console.log(`[EMAIL SEND SIMULATOR]`);
    console.log(`To User ID : ${userId}`);
    console.log(`Type       : ${type}`);
    console.log(`Message    : ${message}`);
    console.log(`==================================================\n`);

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
