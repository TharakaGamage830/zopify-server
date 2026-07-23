import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class EmailService {
  private transporter: nodemailer.Transporter | null = null;
  private readonly logger = new Logger(EmailService.name);
  private readonly fromAddress: string;

  constructor(private config: ConfigService) {
    const host = this.config.get<string>('SMTP_HOST');
    const port = this.config.get<number>('SMTP_PORT', 587);
    const user = this.config.get<string>('SMTP_USER');
    const pass = this.config.get<string>('SMTP_PASS');
    this.fromAddress = this.config.get<string>('SMTP_FROM', 'Zopify <noreply@zopify.com>');

    if (host && user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });
      this.logger.log(`Email transporter configured: ${host}:${port}`);
    } else {
      this.logger.warn('SMTP not configured — emails will be logged to console only');
    }
  }

  async sendMail(to: string, subject: string, html: string): Promise<boolean> {
    if (!this.transporter) {
      this.logger.log(`[EMAIL SIMULATOR] To: ${to} | Subject: ${subject}`);
      this.logger.log(`[EMAIL SIMULATOR] Body preview: ${html.substring(0, 200)}...`);
      return true;
    }

    try {
      await this.transporter.sendMail({
        from: this.fromAddress,
        to,
        subject,
        html,
      });
      this.logger.log(`Email sent to ${to}: ${subject}`);
      return true;
    } catch (error) {
      this.logger.error(`Failed to send email to ${to}: ${error.message}`);
      return false;
    }
  }

  /**
   * Send a welcome email to a newly registered user.
   */
  async sendWelcomeEmail(email: string, fullName: string): Promise<boolean> {
    const subject = 'Welcome to Zopify! 🎉';
    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #f7f7f7; border-radius: 12px; overflow: hidden;">
        <div style="background: linear-gradient(135deg, #4A2EE0 0%, #5B3DF5 50%, #7C6BFF 100%); padding: 40px 32px; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 28px; font-weight: 700;">Welcome to Zopify!</h1>
        </div>
        <div style="padding: 32px; background: #ffffff;">
          <p style="color: #1a1a1a; font-size: 16px; line-height: 1.6; margin: 0 0 16px;">
            Hi <strong>${fullName}</strong>,
          </p>
          <p style="color: #5f5f5f; font-size: 15px; line-height: 1.6; margin: 0 0 24px;">
            Thank you for joining Zopify! We're thrilled to have you. Explore our curated catalog of premium products and enjoy a seamless shopping experience.
          </p>
          <div style="text-align: center; margin: 24px 0;">
            <a href="#" style="display: inline-block; background: #5B3DF5; color: #ffffff; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 15px;">
              Start Shopping
            </a>
          </div>
          <p style="color: #8e9095; font-size: 13px; line-height: 1.5; margin: 24px 0 0; text-align: center;">
            If you have any questions, reply to this email or reach us via WhatsApp.
          </p>
        </div>
        <div style="padding: 20px 32px; background: #f0f0f0; text-align: center;">
          <p style="color: #8e9095; font-size: 12px; margin: 0;">© ${new Date().getFullYear()} Zopify. All rights reserved.</p>
        </div>
      </div>
    `;
    return this.sendMail(email, subject, html);
  }

  /**
   * Send an order confirmation email.
   */
  async sendOrderConfirmationEmail(
    email: string,
    fullName: string,
    orderId: string,
    totalAmount: number,
  ): Promise<boolean> {
    const subject = `Order Confirmed — #${orderId.substring(0, 8).toUpperCase()}`;
    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #f7f7f7; border-radius: 12px; overflow: hidden;">
        <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); padding: 40px 32px; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 700;">Order Confirmed ✅</h1>
        </div>
        <div style="padding: 32px; background: #ffffff;">
          <p style="color: #1a1a1a; font-size: 16px; line-height: 1.6; margin: 0 0 16px;">
            Hi <strong>${fullName}</strong>,
          </p>
          <p style="color: #5f5f5f; font-size: 15px; line-height: 1.6; margin: 0 0 16px;">
            Your order has been placed successfully! Here are your details:
          </p>
          <div style="background: #f7f7f7; border-radius: 8px; padding: 20px; margin: 16px 0;">
            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="color: #8e9095; font-size: 14px; padding: 8px 0;">Order ID</td>
                <td style="color: #1a1a1a; font-size: 14px; padding: 8px 0; text-align: right; font-weight: 600;">#${orderId.substring(0, 8).toUpperCase()}</td>
              </tr>
              <tr>
                <td style="color: #8e9095; font-size: 14px; padding: 8px 0;">Total Amount</td>
                <td style="color: #1a1a1a; font-size: 14px; padding: 8px 0; text-align: right; font-weight: 600;">Rs. ${totalAmount.toFixed(2)}</td>
              </tr>
              <tr>
                <td style="color: #8e9095; font-size: 14px; padding: 8px 0;">Status</td>
                <td style="color: #10b981; font-size: 14px; padding: 8px 0; text-align: right; font-weight: 600;">Pending</td>
              </tr>
            </table>
          </div>
          <p style="color: #8e9095; font-size: 13px; line-height: 1.5; margin: 24px 0 0; text-align: center;">
            We'll notify you when your order ships. Thank you for shopping with Zopify!
          </p>
        </div>
        <div style="padding: 20px 32px; background: #f0f0f0; text-align: center;">
          <p style="color: #8e9095; font-size: 12px; margin: 0;">© ${new Date().getFullYear()} Zopify. All rights reserved.</p>
        </div>
      </div>
    `;
    return this.sendMail(email, subject, html);
  }

  /**
   * Send a password reset token email.
   */
  async sendPasswordResetEmail(
    email: string,
    fullName: string,
    resetToken: string,
  ): Promise<boolean> {
    return this.sendForgotPasswordOtpEmail(email, fullName, resetToken);
  }

  /**
   * Send registration OTP email
   */
  async sendRegistrationOtpEmail(email: string, fullName: string, otp: string): Promise<boolean> {

    const subject = `${otp} is your Zopify Registration Verification Code`;
    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #f8fafc; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0;">
        <div style="background: linear-gradient(135deg, #4f46e5 0%, #6366f1 100%); padding: 36px 32px; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 26px; font-weight: 800; letter-spacing: -0.5px;">Zopify Account Verification</h1>
          <p style="color: #e0e7ff; font-size: 14px; margin: 8px 0 0 0;">Complete your registration</p>
        </div>
        <div style="padding: 32px; background: #ffffff;">
          <p style="color: #1e293b; font-size: 16px; margin: 0 0 16px;">Hello <strong>${fullName || 'Valued Customer'}</strong>,</p>
          <p style="color: #64748b; font-size: 14px; line-height: 1.6; margin: 0 0 24px;">
            Thank you for creating an account with Zopify! Please use the 6-digit verification code below to verify your email address. This code is valid for 10 minutes.
          </p>
          <div style="background: #f1f5f9; border: 2px dashed #6366f1; border-radius: 12px; padding: 24px; text-align: center; margin: 0 0 24px;">
            <span style="font-size: 36px; font-weight: 900; letter-spacing: 8px; color: #4f46e5; font-family: monospace;">${otp}</span>
          </div>
          <p style="color: #94a3b8; font-size: 12px; line-height: 1.5; margin: 0; text-align: center;">
            If you did not request this verification code, please ignore this email.
          </p>
        </div>
        <div style="padding: 20px 32px; background: #f8fafc; text-align: center; border-top: 1px solid #e2e8f0;">
          <p style="color: #94a3b8; font-size: 12px; margin: 0;">© ${new Date().getFullYear()} Zopify. All rights reserved.</p>
        </div>
      </div>
    `;
    return this.sendMail(email, subject, html);
  }

  /**
   * Send forgot password OTP email
   */
  async sendForgotPasswordOtpEmail(email: string, fullName: string, otp: string): Promise<boolean> {
    const subject = `${otp} is your Zopify Password Reset OTP`;
    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #f8fafc; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0;">
        <div style="background: linear-gradient(135deg, #0284c7 0%, #06b6d4 100%); padding: 36px 32px; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 26px; font-weight: 800;">Password Reset Request</h1>
          <p style="color: #e0f2fe; font-size: 14px; margin: 8px 0 0 0;">Secure Password Recovery</p>
        </div>
        <div style="padding: 32px; background: #ffffff;">
          <p style="color: #1e293b; font-size: 16px; margin: 0 0 16px;">Hello <strong>${fullName || 'User'}</strong>,</p>
          <p style="color: #64748b; font-size: 14px; line-height: 1.6; margin: 0 0 24px;">
            We received a request to reset your Zopify account password. Enter the 6-digit OTP code below to confirm your password reset. This code expires in 10 minutes.
          </p>
          <div style="background: #f0f9ff; border: 2px dashed #0284c7; border-radius: 12px; padding: 24px; text-align: center; margin: 0 0 24px;">
            <span style="font-size: 36px; font-weight: 900; letter-spacing: 8px; color: #0284c7; font-family: monospace;">${otp}</span>
          </div>
          <p style="color: #ef4444; font-size: 12px; line-height: 1.5; margin: 0; text-align: center;">
            If you did not initiate this request, someone may be trying to access your account. Please secure your email address immediately.
          </p>
        </div>
        <div style="padding: 20px 32px; background: #f8fafc; text-align: center; border-top: 1px solid #e2e8f0;">
          <p style="color: #94a3b8; font-size: 12px; margin: 0;">© ${new Date().getFullYear()} Zopify. All rights reserved.</p>
        </div>
      </div>
    `;
    return this.sendMail(email, subject, html);
  }

  /**
   * Send Contact Us submission notification directly to tharakaashen830@gmail.com
   */
  async sendContactUsAdminNotification(name: string, senderEmail: string, subjectStr: string, message: string): Promise<boolean> {
    const adminEmail = 'tharakaashen830@gmail.com';
    const subject = `[Contact Form] ${subjectStr || 'New Support Inquiry'} - ${name}`;
    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #f8fafc; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0;">
        <div style="background: linear-gradient(135deg, #1e293b 0%, #334155 100%); padding: 32px; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 22px; font-weight: 700;">New Contact Us Form Message</h1>
        </div>
        <div style="padding: 32px; background: #ffffff;">
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
            <tr>
              <td style="padding: 8px 0; color: #64748b; font-size: 13px; font-weight: 600; width: 100px;">Sender Name:</td>
              <td style="padding: 8px 0; color: #0f172a; font-size: 14px; font-weight: 700;">${name}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748b; font-size: 13px; font-weight: 600;">Sender Email:</td>
              <td style="padding: 8px 0; color: #2563eb; font-size: 14px; font-weight: 600;">${senderEmail}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748b; font-size: 13px; font-weight: 600;">Subject:</td>
              <td style="padding: 8px 0; color: #0f172a; font-size: 14px; font-weight: 600;">${subjectStr || 'N/A'}</td>
            </tr>
          </table>

          <div style="background: #f1f5f9; border-left: 4px solid #3b82f6; border-radius: 8px; padding: 20px;">
            <p style="color: #64748b; font-size: 12px; text-transform: uppercase; font-weight: 700; margin: 0 0 8px 0;">Message Content:</p>
            <p style="color: #1e293b; font-size: 14px; line-height: 1.6; margin: 0; white-space: pre-wrap;">${message}</p>
          </div>
        </div>
      </div>
    `;
    return this.sendMail(adminEmail, subject, html);
  }

  /**
   * Send Order Payment Success Receipt Email to customer
   */
  async sendPaymentReceiptEmail(email: string, fullName: string, order: any): Promise<boolean> {
    const orderIdShort = order.id ? order.id.substring(0, 8).toUpperCase() : 'RECEIPT';
    const subject = `Payment Receipt & Order Confirmation #${orderIdShort} — Zopify`;

    const itemsHtml = (order.items || [])
      .map((item: any) => `
        <tr>
          <td style="padding: 12px; border-bottom: 1px solid #f1f5f9; color: #1e293b; font-size: 14px; font-weight: 600;">${item.product?.name || item.productName || 'Product'}</td>
          <td style="padding: 12px; border-bottom: 1px solid #f1f5f9; color: #64748b; font-size: 14px; text-align: center;">${item.quantity}</td>
          <td style="padding: 12px; border-bottom: 1px solid #f1f5f9; color: #059669; font-size: 14px; text-align: right; font-weight: 700;">$${Number(item.unitPrice || 0).toFixed(2)}</td>
        </tr>
      `).join('');

    const totalAmount = Number(order.totalAmount || 0).toFixed(2);

    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #f8fafc; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0;">
        <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); padding: 36px 32px; text-align: center;">
          <div style="background: #ffffff; width: 48px; h-48px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 12px;">
            <span style="font-size: 24px; color: #059669;">✓</span>
          </div>
          <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 800;">Payment Successful!</h1>
          <p style="color: #d1fae5; font-size: 14px; margin: 6px 0 0 0;">Thank you for your purchase</p>
        </div>

        <div style="padding: 32px; background: #ffffff;">
          <p style="color: #1e293b; font-size: 16px; margin: 0 0 16px;">Hello <strong>${fullName || 'Customer'}</strong>,</p>
          <p style="color: #64748b; font-size: 14px; line-height: 1.6; margin: 0 0 24px;">
            Your payment has been successfully processed! Below is your official receipt for Order <strong>#${orderIdShort}</strong>.
          </p>

          <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px; border: 1px solid #f1f5f9; border-radius: 8px; overflow: hidden;">
            <thead>
              <tr style="background: #f8fafc; text-align: left;">
                <th style="padding: 12px; font-size: 12px; color: #64748b; text-transform: uppercase; font-weight: 700;">Item</th>
                <th style="padding: 12px; font-size: 12px; color: #64748b; text-transform: uppercase; font-weight: 700; text-align: center;">Qty</th>
                <th style="padding: 12px; font-size: 12px; color: #64748b; text-transform: uppercase; font-weight: 700; text-align: right;">Price</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>

          <div style="background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 12px; padding: 20px; text-align: right; margin-bottom: 24px;">
            <span style="color: #047857; font-size: 14px; font-weight: 600; display: block; margin-bottom: 4px;">Total Amount Paid</span>
            <span style="color: #065f46; font-size: 28px; font-weight: 900;">$${totalAmount}</span>
          </div>

          <p style="color: #94a3b8; font-size: 12px; line-height: 1.5; text-align: center; margin: 0;">
            You can download a printable PDF copy of your receipt anytime from your Zopify account dashboard.
          </p>
        </div>

        <div style="padding: 20px 32px; background: #f8fafc; text-align: center; border-top: 1px solid #e2e8f0;">
          <p style="color: #94a3b8; font-size: 12px; margin: 0;">© ${new Date().getFullYear()} Zopify. All rights reserved.</p>
        </div>
      </div>
    `;
    return this.sendMail(email, subject, html);
  }
}

