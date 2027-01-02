import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CatalogService } from './catalog.service';
import { CreateServiceDto } from './dto/create-service.dto';
import { UpdateServiceDto } from './dto/update-service.dto';
import { SearchQueryDto } from './dto/category-query.dto';

@ApiTags('services') @Controller('services')
export class ServicesController {
  constructor(private readonly catalog: CatalogService) {}

  @Public() @Get() list(@Query() query: SearchQueryDto) { return this.catalog.searchServices(query); }
  @Public() @Get(':id') get(@Param('id', ParseUUIDPipe) id: string) { return this.catalog.getPublicService(id); }
}

@ApiTags('search') @Controller('search')
export class SearchController {
  constructor(private readonly catalog: CatalogService) {}

  @Public() @Get('services') services(@Query() query: SearchQueryDto) { return this.catalog.searchServices(query); }
  @Public() @Get('providers') providers(@Query() query: SearchQueryDto) { return this.catalog.searchProviders(query); }
}

@ApiTags('providers') @Controller('providers')
export class PublicProvidersController {
  constructor(private readonly catalog: CatalogService) {}

  @Public() @Get(':id') get(@Param('id', ParseUUIDPipe) id: string) { return this.catalog.publicProvider(id); }
  @Public() @Get(':id/services') services(@Param('id', ParseUUIDPipe) id: string) { return this.catalog.publicServicesForProvider(id); }
}

@ApiTags('provider services') @ApiBearerAuth() @Roles(Role.INDIVIDUAL_PROVIDER, Role.COMPANY_OWNER) @Controller('provider/services')
export class ProviderServicesController {
  constructor(private readonly catalog: CatalogService) {}

  @Get() list(@CurrentUser() user: AuthUser) { return this.catalog.listProviderServices(user.id); }
  @Post() @ApiConsumes('multipart/form-data') @UseInterceptors(FilesInterceptor('photos', 5, { limits: { fileSize: 10 * 1024 * 1024, files: 5 } }))
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateServiceDto, @UploadedFiles() files: Express.Multer.File[] = []) { return this.catalog.createProviderService(user.id, dto, files ?? []); }
  @Put(':id') @ApiConsumes('multipart/form-data') @UseInterceptors(FilesInterceptor('photos', 5, { limits: { fileSize: 10 * 1024 * 1024, files: 5 } }))
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateServiceDto, @UploadedFiles() files: Express.Multer.File[] = []) { return this.catalog.updateProviderService(user.id, id, dto, files ?? []); }
  @Delete(':id') deactivate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.catalog.deactivateProviderService(user.id, id); }
}
