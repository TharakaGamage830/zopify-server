import { IsNotEmpty, IsNumber, IsOptional, IsString, IsArray, IsBoolean, Min, MaxLength, MinLength, IsInt } from 'class-validator';

export class CreateProductDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(2, { message: 'Product name must be at least 2 characters long' })
  @MaxLength(120, { message: 'Product name cannot exceed 120 characters' })
  name: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  slug: string;

  @IsString()
  @IsOptional()
  @MaxLength(2000, { message: 'Description cannot exceed 2000 characters' })
  description?: string;

  @IsNumber()
  @Min(0.01, { message: 'Product price must be greater than $0.00' })
  price: number;

  @IsInt({ message: 'Stock quantity must be a whole integer' })
  @Min(0, { message: 'Stock quantity cannot be negative' })
  @IsOptional()
  stockQuantity?: number;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  images?: string[];

  @IsString()
  @IsOptional()
  categoryId?: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
