import { IsArray, ValidateNested, IsString, IsNumber, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class AddonItemDto {
  @IsString()
  productId: string;

  @IsNumber()
  @Min(1)
  quantity: number;
}

export class AddPackageToCartDto {
  @IsString()
  packageId: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AddonItemDto)
  addons: AddonItemDto[];
}
