import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ProviderType, Role } from '../../generated/prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ProvidersService } from './providers.service';
import { RegisterProviderDto } from './dto/register-provider.dto';
import { UpdateProviderDto } from './dto/update-provider.dto';
import { ProviderDocumentDto } from './dto/provider-document.dto';
import { ReplaceServiceAreasDto } from './dto/service-areas.dto';
import { ReplaceAvailabilityDto } from './dto/availability.dto';

@ApiTags('providers') @Controller('providers')
export class ProvidersController {
  constructor(private readonly providers: ProvidersService) {}

  @ApiBearerAuth() @Roles(Role.CUSTOMER) @Post('register') @ApiOperation({ summary: 'Register as an individual provider' })
  registerIndividual(@CurrentUser() user: AuthUser, @Body() dto: RegisterProviderDto) { return this.providers.register(user.id, ProviderType.INDIVIDUAL, dto); }

  @ApiBearerAuth() @Roles(Role.INDIVIDUAL_PROVIDER, Role.COMPANY_OWNER) @Get('me') getMine(@CurrentUser() user: AuthUser) { return this.providers.getMine(user.id); }
  @ApiBearerAuth() @Roles(Role.INDIVIDUAL_PROVIDER, Role.COMPANY_OWNER) @Put('me') updateMine(@CurrentUser() user: AuthUser, @Body() dto: UpdateProviderDto) { return this.providers.updateMine(user.id, dto); }
  @ApiBearerAuth() @Roles(Role.INDIVIDUAL_PROVIDER, Role.COMPANY_OWNER) @Get('me/verification') verification(@CurrentUser() user: AuthUser) { return this.providers.verification(user.id); }

  @ApiBearerAuth() @Roles(Role.INDIVIDUAL_PROVIDER, Role.COMPANY_OWNER) @Post('documents') @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  uploadDocument(@CurrentUser() user: AuthUser, @Body() dto: ProviderDocumentDto, @UploadedFile() file: Express.Multer.File) { return this.providers.uploadDocument(user.id, dto.type, file); }

  @ApiBearerAuth() @Get('documents/:id/url') privateDocumentUrl(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.providers.documentUrl(user.id, user.roles, id); }

  @ApiBearerAuth() @Roles(Role.INDIVIDUAL_PROVIDER, Role.COMPANY_OWNER) @Get('service-areas') getServiceAreas(@CurrentUser() user: AuthUser) { return this.providers.getServiceAreas(user.id); }
  @ApiBearerAuth() @Roles(Role.INDIVIDUAL_PROVIDER, Role.COMPANY_OWNER) @Put('service-areas') replaceServiceAreas(@CurrentUser() user: AuthUser, @Body() dto: ReplaceServiceAreasDto) { return this.providers.replaceServiceAreas(user.id, dto.areas); }
  @ApiBearerAuth() @Roles(Role.INDIVIDUAL_PROVIDER, Role.COMPANY_OWNER) @Put('availability') replaceAvailability(@CurrentUser() user: AuthUser, @Body() dto: ReplaceAvailabilityDto) { return this.providers.replaceAvailability(user.id, dto.availability); }

  @Public() @Get(':id/availability') publicAvailability(@Param('id', ParseUUIDPipe) id: string) { return this.providers.publicAvailability(id); }
}

@ApiTags('companies') @ApiBearerAuth() @Roles(Role.CUSTOMER) @Controller('companies')
export class CompaniesController {
  constructor(private readonly providers: ProvidersService) {}

  @Post() @ApiOperation({ summary: 'Register as a company provider' })
  register(@CurrentUser() user: AuthUser, @Body() dto: RegisterProviderDto) { return this.providers.register(user.id, ProviderType.COMPANY, dto); }
}
