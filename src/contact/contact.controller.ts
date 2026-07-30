import { Controller, Post, Body, BadRequestException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { EmailService } from '../common/email/email.service';

export class ContactFormDto {
  name: string;
  email: string;
  subject?: string;
  message: string;
}

@Throttle({ default: { limit: 5, ttl: 60000 } })
@Controller('api/v1/contact')
export class ContactController {
  constructor(private readonly emailService: EmailService) {}

  @Post()
  async submitContactForm(@Body() dto: ContactFormDto) {
    if (!dto.name || !dto.email || !dto.message) {
      throw new BadRequestException('Name, email, and message are required fields.');
    }

    await this.emailService.sendContactUsAdminNotification(
      dto.name,
      dto.email,
      dto.subject || 'Support Inquiry',
      dto.message,
    );

    return {
      success: true,
      message: 'Your inquiry has been submitted and sent to tharakaashen830@gmail.com',
    };
  }
}
