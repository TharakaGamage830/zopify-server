import { IsString, IsOptional, IsNumber, IsEnum, IsArray, ValidateNested, IsBoolean, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { AddonLimitType } from '@prisma/client';
import { PackageProductItemDto } from './create-package.dto';

export class UpdatePackageDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  slug?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;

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

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PackageProductItemDto)
  products?: PackageProductItemDto[];
}
