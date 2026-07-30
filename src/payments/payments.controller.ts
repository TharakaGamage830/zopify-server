import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  UseGuards,
  Req,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { GetUser } from '../auth/decorators/get-user.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PayHereAdapter } from './payhere.adapter.js';
import { ConfigService } from '@nestjs/config';

@Throttle({ default: { limit: 10, ttl: 60000 } })
@Controller('api/v1/payments')
export class PaymentsController {
  private readonly logger = new Logger(PaymentsController.name);

  constructor(
    private prisma: PrismaService,
    private payhere: PayHereAdapter,
    private config: ConfigService,
  ) {}

  /**
   * POST /api/v1/payments/initiate
   * Initiates a PayHere payment session for a given order.
   */
  @UseGuards(JwtAuthGuard)
  @Post('initiate')
  async initiatePayment(
    @GetUser('id') userId: string,
    @Body() body: { orderId: string },
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id: body.orderId },
      include: { user: { select: { email: true, fullName: true } } },
    });

    if (!order || order.userId !== userId) {
      throw new NotFoundException('Order not found');
    }

    if (!this.payhere.isConfigured()) {
      throw new BadRequestException('Payment gateway is not configured. Please use COD.');
    }

    const backendUrl = this.config.get<string>('BACKEND_URL', 'http://localhost:3000');
    const frontendUrl = this.config.get<string>('FRONTEND_URL', 'http://localhost:4000');

    const result = await this.payhere.initiatePayment({
      orderId: order.id,
      amount: Number(order.totalAmount),
      currency: 'LKR',
      customerName: order.user.fullName,
      customerEmail: order.user.email,
      description: `Zopify Order #${order.id.substring(0, 8).toUpperCase()}`,
      returnUrl: `${frontendUrl}?payment=success&orderId=${order.id}`,
      cancelUrl: `${frontendUrl}?payment=cancelled&orderId=${order.id}`,
      notifyUrl: `${backendUrl}/api/v1/payments/notify`,
    });

    // Update order payment status to processing
    await this.prisma.order.update({
      where: { id: order.id },
      data: { paymentStatus: 'processing' },
    });

    return result;
  }

  /**
   * POST /api/v1/payments/notify
   * PayHere server-to-server callback. No auth guard — PayHere calls this directly.
   */
  @Post('notify')
  async handleNotify(@Body() payload: Record<string, any>) {
    this.logger.log(`PayHere notify callback received for order: ${payload.order_id}`);

    const result = await this.payhere.verifyPayment(payload);

    if (!result.verified) {
      this.logger.warn(`PayHere payment verification failed for order ${result.orderId}`);
      return { status: 'verification_failed' };
    }

    const order = await this.prisma.order.findUnique({
      where: { id: result.orderId },
    });

    if (!order) {
      this.logger.warn(`Order not found for PayHere callback: ${result.orderId}`);
      return { status: 'order_not_found' };
    }

    // Update payment status based on PayHere result
    let paymentStatus: string;
    switch (result.status) {
      case 'success':
        paymentStatus = 'paid';
        break;
      case 'pending':
        paymentStatus = 'processing';
        break;
      case 'cancelled':
        paymentStatus = 'cancelled';
        break;
      default:
        paymentStatus = 'failed';
    }

    await this.prisma.order.update({
      where: { id: result.orderId },
      data: { paymentStatus },
    });

    this.logger.log(`Order ${result.orderId} payment status updated to: ${paymentStatus}`);
    return { status: 'ok' };
  }

  /**
   * GET /api/v1/payments/status/:orderId
   * Check current payment status for an order.
   */
  @UseGuards(JwtAuthGuard)
  @Get('status/:orderId')
  async getPaymentStatus(
    @GetUser('id') userId: string,
    @Param('orderId') orderId: string,
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, userId: true, paymentStatus: true, totalAmount: true },
    });

    if (!order || order.userId !== userId) {
      throw new NotFoundException('Order not found');
    }

    return {
      orderId: order.id,
      paymentStatus: order.paymentStatus,
      totalAmount: order.totalAmount,
    };
  }
}
