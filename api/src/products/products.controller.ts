import { Controller, Get, Param } from '@nestjs/common';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe';
import { ProductResponse } from './product-response';
import { ProductsService } from './products.service';

// Los GET no llevan @Roles(): basta con estar autenticado (admin o manager).
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  findAll(): Promise<ProductResponse[]> {
    return this.productsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseIdPipe) id: number): Promise<ProductResponse> {
    return this.productsService.findOne(id);
  }
}
