import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { AdminCategoriesController, CategoriesController } from '../categories/categories.controller';
import { AdminServicesController } from './admin-services.controller';
import { ProviderServicesController, PublicProvidersController, SearchController, ServicesController } from './services.controller';
import { CatalogService } from './catalog.service';

@Module({ imports: [StorageModule], controllers: [CategoriesController, AdminCategoriesController, ServicesController, ProviderServicesController, AdminServicesController, SearchController, PublicProvidersController], providers: [CatalogService], exports: [CatalogService] })
export class CatalogModule {}
