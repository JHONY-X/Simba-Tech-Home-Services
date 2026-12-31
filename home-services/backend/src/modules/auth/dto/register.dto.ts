import { IsBoolean, IsEnum, IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Language } from '../../../generated/prisma/client';

export class RegisterDto {
  @ApiProperty() @IsString() @MinLength(2) name!: string;
  @ApiProperty({ example: '0912345678' }) @IsString() phone!: string;
  @ApiProperty() @IsString() @MinLength(8) password!: string;
  @ApiProperty({ enum: Language }) @IsEnum(Language) preferredLanguage!: Language;
  @ApiProperty() @IsBoolean() termsAccepted!: boolean;
}
