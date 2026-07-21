import { IsString, IsOptional, IsNumber, Min } from 'class-validator';

export class ShippingEstimateDto {
  @IsString()
  city: string;

  @IsOptional()
  @IsString()
  postalCode?: string;

  @IsOptional()
  @IsString()
  district?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  orderTotal?: number;
}
