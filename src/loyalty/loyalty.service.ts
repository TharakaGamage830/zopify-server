import { Injectable, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class LoyaltyService {
  constructor(private prisma: PrismaService) {}

  async getBalance(userId: string) {
    let account = await this.prisma.loyaltyAccount.findUnique({
      where: { userId },
      include: {
        transactions: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!account) {
      // If for some reason the account doesn't exist yet, create it on-demand
      account = await this.prisma.loyaltyAccount.create({
        data: { userId, pointsBalance: 0 },
        include: { transactions: true },
      });
    }

    return account;
  }

  @OnEvent('user.registered')
  async handleUserRegistered(payload: { id: string; email: string; fullName: string }) {
    try {
      await this.prisma.loyaltyAccount.create({
        data: {
          userId: payload.id,
          pointsBalance: 0,
        },
      });
    } catch (e) {
      console.error('Error creating loyalty account for registered user:', e);
    }
  }

  @OnEvent('order.completed')
  async handleOrderCompleted(payload: { orderId: string; userId: string; totalAmount: number }) {
    try {
      // Earning rule: 1 loyalty point per $10 spent
      const pointsDelta = Math.floor(payload.totalAmount / 10);
      if (pointsDelta <= 0) return;

      await this.prisma.$transaction(async (tx) => {
        let account = await tx.loyaltyAccount.findUnique({
          where: { userId: payload.userId },
        });

        if (!account) {
          account = await tx.loyaltyAccount.create({
            data: { userId: payload.userId, pointsBalance: 0 },
          });
        }

        // Update balance
        await tx.loyaltyAccount.update({
          where: { id: account.id },
          data: {
            pointsBalance: {
              increment: pointsDelta,
            },
          },
        });

        // Log transaction
        await tx.loyaltyTransaction.create({
          data: {
            loyaltyAccountId: account.id,
            orderId: payload.orderId,
            pointsDelta,
            reason: `Earned points from order checkout`,
          },
        });
      });
    } catch (e) {
      console.error('Error processing loyalty points for completed order:', e);
    }
  }
}
