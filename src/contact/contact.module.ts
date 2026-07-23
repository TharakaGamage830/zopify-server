import { Module } from '@nestjs/common';
import { ContactController } from './contact.controller';
import { EmailModule } from '../common/email/email.module';

@Module({
  imports: [EmailModule],
  controllers: [ContactController],
})
export class ContactModule {}
