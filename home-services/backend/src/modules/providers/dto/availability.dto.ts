import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Matches, Max, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class AvailabilitySlotDto {
  @ApiProperty({ minimum: 0, maximum: 6 }) @Type(() => Number) @IsInt() @Min(0) @Max(6) dayOfWeek!: number;
  @ApiProperty({ example: '09:00' }) @IsString() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) startTime!: string;
  @ApiProperty({ example: '17:00' }) @IsString() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) endTime!: string;
  @ApiProperty() @IsOptional() @IsBoolean() isAvailable?: boolean;
}

export class ReplaceAvailabilityDto {
  @ApiProperty({ type: [AvailabilitySlotDto] }) @IsArray() @ArrayMaxSize(42) @ValidateNested({ each: true }) @Type(() => AvailabilitySlotDto) availability!: AvailabilitySlotDto[];
}
