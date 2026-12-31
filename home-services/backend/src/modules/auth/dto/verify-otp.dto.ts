import { IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class VerifyOtpDto {
  @ApiProperty() @IsString() phone!: string;
  @ApiProperty({ example: 'MOCK_OTP' }) @IsString() @MinLength(1) code!: string;
}
