import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe';
import { UserRole } from '../users/user-role.enum';
import { ProductInputDto } from './dto/product-input.dto';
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

  @Post()
  @Roles(UserRole.Admin)
  create(
    @Body() dto: ProductInputDto,
    @CurrentUser() user: AuthUser,
  ): Promise<ProductResponse> {
    return this.productsService.create(dto, user);
  }

  @Put(':id')
  @Roles(UserRole.Admin)
  update(
    @Param('id', ParseIdPipe) id: number,
    @Body() dto: ProductInputDto,
    @CurrentUser() user: AuthUser,
  ): Promise<ProductResponse> {
    return this.productsService.update(id, dto, user);
  }
}
