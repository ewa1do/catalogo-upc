import { Controller, Get, Param } from '@nestjs/common';
import {
  CatalogService,
  CategoryResponse,
  SubcategoryResponse,
} from './catalog.service';

// Sin @Roles(): basta con estar autenticado, y con solo dos roles eso es "admin y manager".
@Controller('categories')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get()
  findCategories(): Promise<CategoryResponse[]> {
    return this.catalogService.findCategories();
  }

  @Get(':categoryCode/subcategories')
  findSubcategories(
    @Param('categoryCode') categoryCode: string,
  ): Promise<SubcategoryResponse[]> {
    return this.catalogService.findSubcategories(categoryCode);
  }
}
