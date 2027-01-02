import { PartialType } from '@nestjs/swagger';
import { RegisterProviderDto } from './register-provider.dto';

export class UpdateProviderDto extends PartialType(RegisterProviderDto) {}
