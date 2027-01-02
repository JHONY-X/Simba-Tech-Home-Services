import { Body, Controller, Get, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { ActiveRoleDto } from './dto/active-role.dto';
import { UsersService } from './users.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

@ApiTags('me') @ApiBearerAuth() @Controller('me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get() getMe(@CurrentUser() user: AuthUser) { return this.users.getMe(user.id); }
  @Put() updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) { return this.users.updateMe(user.id, dto); }
  @Get('roles') getRoles(@CurrentUser() user: AuthUser) { return this.users.getRoles(user.id); }
  @Post('active-role') setActiveRole(@CurrentUser() user: AuthUser, @Body() dto: ActiveRoleDto) { return this.users.setActiveRole(user.id, dto.role); }
}
