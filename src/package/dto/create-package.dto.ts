import { IsString, IsOptional, IsNumber, IsEnum, IsArray, ValidateNested, IsBoolean, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { AddonLimitType } from '@prisma/client';

export class PackageProductItemDto {
  @IsString()
  productId: string;

  @IsNumber()
  @Min(1)
  quantity: number;
}

export class CreatePackageDto {
  @IsString()
  name: string;

  @IsString()
  slug: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsNumber()
  @Min(0)
  price: number;

  @IsOptional()
  images?: any[];

  @IsOptional()
  @IsEnum(AddonLimitType)
  addonLimitType?: AddonLimitType;

  @IsOptional()
  @IsNumber()
  @Min(0)
  addonLimitValue?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PackageProductItemDto)
  products: PackageProductItemDto[];
}
