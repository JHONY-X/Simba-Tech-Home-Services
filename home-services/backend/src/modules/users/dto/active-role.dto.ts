import { IsEnum } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Role } from '../../../generated/prisma/client';

export class ActiveRoleDto {
  @ApiProperty({ enum: Role }) @IsEnum(Role) role!: Role;
}
