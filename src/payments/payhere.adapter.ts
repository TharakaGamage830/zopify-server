import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import type {
  PaymentProvider,
  PaymentInitiationResult,
  PaymentVerificationResult,
} from '../common/interfaces/payment-provider.interface.js';

/**
 * PayHere Lite payment adapter for Sri Lankan e-commerce.
 * Docs: https://support.payhere.lk/api-&-mobile-sdk/payhere-checkout
 */
@Injectable()
export class PayHereAdapter implements PaymentProvider {
  private readonly logger = new Logger(PayHereAdapter.name);
  private readonly merchantId: string;
  private readonly merchantSecret: string;
  private readonly isSandbox: boolean;

  constructor(private config: ConfigService) {
    this.merchantId = this.config.get<string>('PAYHERE_MERCHANT_ID', '');
    this.merchantSecret = this.config.get<string>('PAYHERE_MERCHANT_SECRET', '');
    this.isSandbox = this.config.get<string>('PAYHERE_SANDBOX', 'true') === 'true';
  }

  private get baseUrl(): string {
    return this.isSandbox
      ? 'https://sandbox.payhere.lk/pay/checkout'
      : 'https://www.payhere.lk/pay/checkout';
  }

  /**
   * Generate MD5 hash for PayHere payment verification.
   * Formula: merchant_id + order_id + amount (formatted) + currency + MD5(merchant_secret)
   */
  private generateHash(orderId: string, amount: number, currency: string): string {
    const merchantSecretHash = crypto
      .createHash('md5')
      .update(this.merchantSecret)
      .digest('hex')
      .toUpperCase();

    const amountFormatted = amount.toFixed(2);
    const hashString = `${this.merchantId}${orderId}${amountFormatted}${currency}${merchantSecretHash}`;

    return crypto
      .createHash('md5')
      .update(hashString)
      .digest('hex')
      .toUpperCase();
  }

  async initiatePayment(params: {
    orderId: string;
    amount: number;
    currency: string;
    customerName: string;
    customerEmail: string;
    description: string;
    returnUrl: string;
    cancelUrl: string;
    notifyUrl: string;
  }): Promise<PaymentInitiationResult> {
    const hash = this.generateHash(params.orderId, params.amount, params.currency);

    // Build PayHere checkout form data
    const formData = {
      merchant_id: this.merchantId,
      return_url: params.returnUrl,
      cancel_url: params.cancelUrl,
      notify_url: params.notifyUrl,
      order_id: params.orderId,
      items: params.description,
      currency: params.currency,
      amount: params.amount.toFixed(2),
      first_name: params.customerName.split(' ')[0] || params.customerName,
      last_name: params.customerName.split(' ').slice(1).join(' ') || '',
      email: params.customerEmail,
      phone: '',
      address: '',
      city: '',
      country: 'Sri Lanka',
      hash,
    };

    this.logger.log(`PayHere payment initiated for order ${params.orderId}: Rs. ${params.amount}`);

    return {
      paymentUrl: this.baseUrl,
      paymentId: params.orderId,
      metadata: formData,
    };
  }

  async verifyPayment(payload: Record<string, any>): Promise<PaymentVerificationResult> {
    const {
      merchant_id,
      order_id,
      payhere_amount,
      payhere_currency,
      status_code,
      md5sig,
    } = payload;

    // Verify the MD5 signature
    const merchantSecretHash = crypto
      .createHash('md5')
      .update(this.merchantSecret)
      .digest('hex')
      .toUpperCase();

    const localSig = crypto
      .createHash('md5')
      .update(
        `${merchant_id}${order_id}${payhere_amount}${payhere_currency}${status_code}${merchantSecretHash}`,
      )
      .digest('hex')
      .toUpperCase();

    const verified = localSig === md5sig;

    if (!verified) {
      this.logger.warn(`PayHere signature mismatch for order ${order_id}`);
    }

    // PayHere status codes: 2 = success, 0 = pending, -1 = cancelled, -2 = failed, -3 = chargedback
    let status: 'success' | 'pending' | 'failed' | 'cancelled';
    switch (parseInt(status_code, 10)) {
      case 2:
        status = 'success';
        break;
      case 0:
        status = 'pending';
        break;
      case -1:
        status = 'cancelled';
        break;
      default:
        status = 'failed';
    }

    this.logger.log(`PayHere payment verification for order ${order_id}: ${status} (verified: ${verified})`);

    return {
      verified,
      orderId: order_id,
      status,
      transactionId: payload.payment_id,
      amount: parseFloat(payhere_amount),
    };
  }

  /**
   * Check if PayHere is configured with credentials.
   */
  isConfigured(): boolean {
    return !!(this.merchantId && this.merchantSecret);
  }
}
