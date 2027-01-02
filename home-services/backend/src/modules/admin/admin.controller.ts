import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AdminService } from './admin.service';
import { ProviderQueryDto } from './dto/provider-query.dto';
import { ReasonDto } from './dto/reason.dto';

@ApiTags('admin providers') @ApiBearerAuth() @Roles(Role.ADMIN) @Controller('admin/providers')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get() list(@Query() query: ProviderQueryDto) { return this.admin.listProviders(query); }
  @Get(':id') get(@Param('id', ParseUUIDPipe) id: string) { return this.admin.getProvider(id); }
  @Post(':id/approve') approve(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.admin.approve(id, user.id); }
  @Post(':id/reject') reject(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) { return this.admin.reject(id, user.id, dto.reason); }
  @Post(':id/suspend') suspend(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) { return this.admin.suspend(id, user.id, dto.reason); }
}
