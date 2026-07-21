import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller.js';
import { PayHereAdapter } from './payhere.adapter.js';

@Module({
  controllers: [PaymentsController],
  providers: [PayHereAdapter],
  exports: [PayHereAdapter],
})
export class PaymentsModule {}
