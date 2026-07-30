import { IsString, IsOptional, IsBoolean, IsNumber } from 'class-validator';

export class CreateCmsPageDto {
  @IsString()
  title: string;

  @IsString()
  slug: string;

  @IsString()
  content: string;

  @IsOptional()
  @IsString()
  type?: string; // "page" | "banner" | "faq"

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @IsOptional()
  @IsNumber()
  sortOrder?: number;

  @IsOptional()
  @IsString()
  imageUrl?: string;
}
