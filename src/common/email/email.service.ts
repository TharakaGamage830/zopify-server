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
   * Send a password reset email.
   */
  async sendPasswordResetEmail(
    email: string,
    fullName: string,
    resetToken: string,
  ): Promise<boolean> {
    const subject = 'Reset Your Password — Zopify';
    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #f7f7f7; border-radius: 12px; overflow: hidden;">
        <div style="background: linear-gradient(135deg, #4A2EE0 0%, #5B3DF5 50%, #7C6BFF 100%); padding: 40px 32px; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 700;">Password Reset</h1>
        </div>
        <div style="padding: 32px; background: #ffffff;">
          <p style="color: #1a1a1a; font-size: 16px; line-height: 1.6; margin: 0 0 16px;">
            Hi <strong>${fullName}</strong>,
          </p>
          <p style="color: #5f5f5f; font-size: 15px; line-height: 1.6; margin: 0 0 16px;">
            You requested a password reset. Use the code below to reset your password. This code expires in 15 minutes.
          </p>
          <div style="background: #f7f7f7; border: 2px dashed #5B3DF5; border-radius: 8px; padding: 20px; text-align: center; margin: 24px 0;">
            <p style="color: #5B3DF5; font-size: 28px; font-weight: 700; letter-spacing: 4px; margin: 0;">${resetToken}</p>
          </div>
          <p style="color: #ef4444; font-size: 13px; line-height: 1.5; margin: 16px 0 0; text-align: center;">
            If you did not request this, please ignore this email.
          </p>
        </div>
        <div style="padding: 20px 32px; background: #f0f0f0; text-align: center;">
          <p style="color: #8e9095; font-size: 12px; margin: 0;">© ${new Date().getFullYear()} Zopify. All rights reserved.</p>
        </div>
      </div>
    `;
    return this.sendMail(email, subject, html);
  }
}
