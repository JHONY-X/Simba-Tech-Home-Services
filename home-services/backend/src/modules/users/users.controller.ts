import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { ActiveRoleDto } from './dto/active-role.dto';
import { UsersService } from './users.service';

@ApiTags('me') @ApiBearerAuth() @Controller('me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get() getMe(@CurrentUser() user: AuthUser) { return this.users.getMe(user.id); }
  @Get('roles') getRoles(@CurrentUser() user: AuthUser) { return this.users.getRoles(user.id); }
  @Post('active-role') setActiveRole(@CurrentUser() user: AuthUser, @Body() dto: ActiveRoleDto) { return this.users.setActiveRole(user.id, dto.role); }
}
