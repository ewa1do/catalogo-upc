import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import type { AuthUser } from '../auth/auth-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe';
import { UserRole } from '../users/user-role.enum';
import { ListProductsQueryDto } from './dto/list-products-query.dto';
import { ProductInputDto } from './dto/product-input.dto';
import { ProductResponse } from './product-response';
import { ProductsService } from './products.service';

export const DELETE_WITH_GET =
  'Para eliminar un producto se usa DELETE /products/:id. Un GET no debe borrar datos. Ver README, "Supuestos y decisiones".';

// Los GET no llevan @Roles(): basta con estar autenticado (admin o manager).
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  // El body sigue siendo el arreglo del PDF. El total para paginar va en X-Total-Count, en toda respuesta 200,
  // con o sin parámetros (SPEC 06). passthrough: Nest sigue serializando lo que se devuelve.
  @Get()
  async findAll(
    @Query() query: ListProductsQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ProductResponse[]> {
    const { items, total } = await this.productsService.findAll(query);
    res.setHeader('X-Total-Count', String(total));
    return items;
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

  // 204 sin cuerpo: no hay nada útil que devolver, y el Front recarga el listado.
  @Delete(':id')
  @Roles(UserRole.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIdPipe) id: number): Promise<void> {
    return this.productsService.remove(id);
  }

  // El PDF pide borrar con GET /products/:id/delete. No borra: el prefetch de Next, un crawler o un
  // <img src> borrarían datos (decisión 7). Es pública porque no lee el id ni toca la BD: así una prueba
  // sin token también ve la explicación.
  @Public()
  @Get(':id/delete')
  @Header('Allow', 'DELETE')
  deleteWithGet(): never {
    throw new HttpException(DELETE_WITH_GET, HttpStatus.METHOD_NOT_ALLOWED);
  }
}
