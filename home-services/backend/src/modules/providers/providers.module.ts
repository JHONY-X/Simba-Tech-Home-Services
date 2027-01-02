import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { CompaniesController, ProvidersController } from './providers.controller';
import { ProvidersService } from './providers.service';

@Module({ imports: [StorageModule], controllers: [ProvidersController, CompaniesController], providers: [ProvidersService], exports: [ProvidersService] })
export class ProvidersModule {}
