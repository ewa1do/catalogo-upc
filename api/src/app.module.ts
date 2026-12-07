import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { dataSourceOptions, ENV_FILE_PATH } from './database/data-source';
import { HealthModule } from './health/health.module';
import { ImportModule } from './import/import.module';
import { ProductsModule } from './products/products.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ENV_FILE_PATH }),
    // Las migraciones pendientes se aplican solas al arrancar la API y el seed.
    TypeOrmModule.forRoot({ ...dataSourceOptions, migrationsRun: true }),
    ImportModule,
    AuthModule,
    CatalogModule,
    ProductsModule,
    HealthModule,
  ],
})
export class AppModule {}
