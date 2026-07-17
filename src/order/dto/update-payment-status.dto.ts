import { IsNotEmpty, IsString } from 'class-validator';

export class UpdatePaymentStatusDto {
  @IsString()
  @IsNotEmpty()
  paymentStatus: string;
}
