import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ReasonDto } from '../admin/dto/reason.dto';
import { CatalogService } from './catalog.service';

@ApiTags('admin services') @ApiBearerAuth() @Roles(Role.ADMIN) @Controller('admin/services')
export class AdminServicesController {
  constructor(private readonly catalog: CatalogService) {}

  @Post(':id/deactivate') deactivate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) { return this.catalog.deactivateListingAsAdmin(id, user.id, dto.reason); }
}
