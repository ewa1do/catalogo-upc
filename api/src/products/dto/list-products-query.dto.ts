import { Transform, TransformFnParams, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

// Órdenes del listado. Cada uno es una fila de la tabla de ORDER BY de ProductsService.
export const PRODUCT_SORTS = [
  'updated_desc', // última modificación primero
  'updated_asc', // modificación más antigua primero
  'description_asc', // descripción A → Z
  'description_desc', // descripción Z → A
] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

// Los mismos tamaños de página que ofrece el Front. "Todos" es no enviar limit.
export const PAGE_SIZES = [10, 20, 50, 100] as const;

const trim = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' ? value.trim() : value;

// Query opcional de GET /products (SPEC 06). Sin parámetros, la respuesta es la del PDF: todos, por id.
// Lo que llega en la query es texto: @Type lo convierte a número antes de validar ("abc" queda en NaN y falla).
// Un parámetro que no está aquí responde 400, por el forbidNonWhitelisted global, igual que en el body.
export class ListProductsQueryDto {
  @IsIn(PRODUCT_SORTS, {
    message: `sort debe ser uno de: ${PRODUCT_SORTS.join(', ')}`,
  })
  @IsOptional()
  sort?: ProductSort;

  // Busca en el UPC y en la descripción. Vacío o de solo espacios: sin filtro.
  @Transform(trim)
  @MaxLength(100, { message: 'q admite hasta 100 caracteres' })
  @IsString({ message: 'q debe ser un texto' })
  @IsOptional()
  q?: string;

  // Sin limit se ignora: sin tamaño de página no hay páginas.
  @Type(() => Number)
  @Min(1, { message: 'page debe ser un entero mayor o igual a 1' })
  @IsInt({ message: 'page debe ser un entero mayor o igual a 1' })
  @IsOptional()
  page?: number;

  // Ausente: todos los productos.
  @Type(() => Number)
  @IsIn(PAGE_SIZES, {
    message: 'limit debe ser 10, 20, 50 o 100. Para ver todos, omítelo',
  })
  @IsOptional()
  limit?: number;
}
