/**
 * Abstract interface for payment providers.
 * Implement this for each payment gateway (PayHere, Stripe, etc.)
 */
export interface PaymentProvider {
  /**
   * Initiate a payment session for a given order.
   * Returns a payment URL or session data for the frontend to redirect to.
   */
  initiatePayment(params: {
    orderId: string;
    amount: number;
    currency: string;
    customerName: string;
    customerEmail: string;
    description: string;
    returnUrl: string;
    cancelUrl: string;
    notifyUrl: string;
  }): Promise<PaymentInitiationResult>;

  /**
   * Verify a payment callback/notification from the gateway.
   * Returns true if the payment is verified and authentic.
   */
  verifyPayment(payload: Record<string, any>): Promise<PaymentVerificationResult>;
}

export interface PaymentInitiationResult {
  /** URL to redirect the customer to for payment */
  paymentUrl: string;
  /** Gateway-specific payment/session ID */
  paymentId: string;
  /** Any additional data the frontend may need */
  metadata?: Record<string, any>;
}

export interface PaymentVerificationResult {
  /** Whether the payment was verified successfully */
  verified: boolean;
  /** The order ID this payment belongs to */
  orderId: string;
  /** Payment status from the gateway */
  status: 'success' | 'pending' | 'failed' | 'cancelled';
  /** Gateway-specific payment/transaction ID */
  transactionId?: string;
  /** Amount that was paid */
  amount?: number;
}
