import { IsString, IsNumber, IsOptional, IsEnum, Min } from 'class-validator';
import { RefundStatus } from '@prisma/client';

export class CreateRefundRequestDto {
  @IsString()
  orderId: string;

  @IsString()
  reason: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  refundAmount?: number;
}

export class UpdateRefundStatusDto {
  @IsEnum(RefundStatus)
  status: RefundStatus;

  @IsOptional()
  @IsString()
  adminNotes?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  refundAmount?: number;
}
