import { IsString, IsNumber, IsOptional, IsBoolean, Min } from 'class-validator';

export class CreateVariantDto {
  @IsString()
  sku: string;

  @IsString()
  name: string;

  @IsNumber()
  @Min(0)
  price: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  stock?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  weight?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateOptionGroupDto {
  @IsString()
  name: string;

  @IsString({ each: true })
  values: string[];
}
