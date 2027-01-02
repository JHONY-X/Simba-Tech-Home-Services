import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';
import { ServicePricing } from '../../../generated/prisma/client';

export class CreateServiceDto {
  @ApiProperty() @IsUUID() categoryId!: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(160) title!: string;
  @ApiProperty() @IsString() @MinLength(5) @MaxLength(4000) description!: string;
  @ApiProperty({ enum: ServicePricing }) @IsEnum(ServicePricing) pricing!: ServicePricing;
  @ApiProperty({ minimum: 0, description: 'Price in santim (1 ETB = 100 santim)' }) @Type(() => Number) @IsInt() @Min(0) @Max(2_000_000_000) priceSantim!: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) scope?: string;
}
