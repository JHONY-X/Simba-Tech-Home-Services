import { IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class PhoneDto {
  @ApiProperty({ example: '0912345678' }) @IsString() phone!: string;
}
