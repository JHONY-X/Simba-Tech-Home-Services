import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class ServiceAreaDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(100) city!: string;
  @ApiProperty() @IsOptional() @IsString() @MaxLength(100) subCity?: string;
}

export class ReplaceServiceAreasDto {
  @ApiProperty({ type: [ServiceAreaDto] }) @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => ServiceAreaDto) areas!: ServiceAreaDto[];
}
