import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { PhoneDto } from './dto/phone.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { LoginDto } from './dto/login.dto';
import { TokenDto } from './dto/token.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('register') @ApiOperation({ summary: 'Register a customer account' })
  register(@Body() dto: RegisterDto) { return this.auth.register(dto); }

  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('verify-otp') verify(@Body() dto: VerifyOtpDto) { return this.auth.verifyOtp(dto.phone, dto.code); }
  @Public() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('resend-otp') resend(@Body() dto: PhoneDto) { return this.auth.resendOtp(dto.phone); }

  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('login') login(@Body() dto: LoginDto, @Req() request: Request) { return this.auth.login(dto.phone, dto.password, request.ip); }

  @Public() @Post('refresh') refresh(@Body() dto: TokenDto) { return this.auth.refresh(dto.refreshToken); }
  @Public() @Post('logout') logout(@Body() dto: TokenDto) { return this.auth.logout(dto.refreshToken); }
  @Public() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('forgot-password') forgot(@Body() dto: PhoneDto) { return this.auth.forgotPassword(dto.phone); }
  @Public() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('reset-password') reset(@Body() dto: ResetPasswordDto) { return this.auth.resetPassword(dto.phone, dto.code, dto.newPassword); }

  @Get('session') @ApiBearerAuth() @ApiOperation({ summary: 'Get current signed-in session' })
  session() { return { message: 'Authenticated' }; }
}
