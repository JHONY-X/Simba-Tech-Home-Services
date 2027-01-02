import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/client';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { CatalogService } from '../services/catalog.service';
import { CreateCategoryDto } from './dto/category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@ApiTags('categories') @Controller('categories')
export class CategoriesController {
  constructor(private readonly catalog: CatalogService) {}

  @Public() @Get() list() { return this.catalog.listCategories(); }
  @Public() @Get(':id') get(@Param('id', ParseUUIDPipe) id: string) { return this.catalog.getCategory(id); }
}

@ApiTags('admin categories') @ApiBearerAuth() @Roles(Role.ADMIN) @Controller('admin/categories')
export class AdminCategoriesController {
  constructor(private readonly catalog: CatalogService) {}

  @Post() create(@Body() dto: CreateCategoryDto) { return this.catalog.createCategory(dto); }
  @Put(':id') update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCategoryDto) { return this.catalog.updateCategory(id, dto); }
  @Delete(':id') deactivate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.catalog.deactivateCategory(id, user.id); }
}
