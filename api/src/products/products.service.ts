import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { AuthUser } from '../auth/auth-user';
import { Category } from '../catalog/entities/category.entity';
import { Subcategory } from '../catalog/entities/subcategory.entity';
import {
  ListProductsQueryDto,
  ProductSort,
} from './dto/list-products-query.dto';
import { ProductInputDto } from './dto/product-input.dto';
import { Product } from './entities/product.entity';
import { ProductResponse, toProductResponse } from './product-response';
import { ACCENTED, toSearchPattern, UNACCENTED } from './search-pattern';

type OrderBy = [
  expression: string,
  direction: 'ASC' | 'DESC',
  nulls?: 'NULLS FIRST' | 'NULLS LAST',
];

// ORDER BY de cada sort. Todos terminan en id, para que las páginas sean estables cuando dos filas empatan.
// Un producto sin modificación se ordena por su alta, y los que no tienen descripción van al final.
export const ORDER_BY: Record<ProductSort | 'id', OrderBy[]> = {
  id: [['p.id', 'ASC']],
  updated_desc: [
    ['COALESCE(p.updated_date, p.date_added)', 'DESC'],
    ['p.id', 'DESC'],
  ],
  updated_asc: [
    ['COALESCE(p.updated_date, p.date_added)', 'ASC'],
    ['p.id', 'ASC'],
  ],
  description_asc: [
    ['p.upc_description', 'ASC', 'NULLS LAST'],
    ['p.id', 'ASC'],
  ],
  description_desc: [
    ['p.upc_description', 'DESC', 'NULLS LAST'],
    ['p.id', 'DESC'],
  ],
};

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(Category)
    private readonly categories: Repository<Category>,
    @InjectRepository(Subcategory)
    private readonly subcategories: Repository<Subcategory>,
  ) {}

  // Sin query, todos ordenados por id, como pide el PDF. Con query, ordena, busca y pagina (SPEC 06). total es
  // la cantidad que cumple q, sin importar page ni limit: el controlador lo manda en X-Total-Count.
  async findAll(
    query: ListProductsQueryDto = {},
  ): Promise<{ items: ProductResponse[]; total: number }> {
    const qb = this.products
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.subcategory', 's');

    if (query.q) {
      // Un solo parámetro enlazado para las dos columnas. La descripción se compara sin tildes y en
      // minúsculas, igual que el patrón.
      qb.where(
        `p.upc_code LIKE :pattern OR lower(translate(p.upc_description, '${ACCENTED}', '${UNACCENTED}')) LIKE :pattern`,
        { pattern: toSearchPattern(query.q) },
      );
    }

    for (const [expression, direction, nulls] of ORDER_BY[query.sort ?? 'id']) {
      qb.addOrderBy(expression, direction, nulls);
    }

    // Sin limit, todos: page solo no alcanza para armar una página.
    // offset/limit y no skip/take: con un join, skip/take arma una subconsulta con DISTINCT que no acepta
    // ordenar por una expresión (COALESCE) y responde 500. La relación es muchos a uno, una fila por producto,
    // así que offset/limit paginan igual.
    if (query.limit) {
      qb.offset(((query.page ?? 1) - 1) * query.limit).limit(query.limit);
    }

    const [products, total] = await qb.getManyAndCount();
    return { items: products.map(toProductResponse), total };
  }

  async findOne(id: number): Promise<ProductResponse> {
    return toProductResponse(await this.findEntity(id));
  }

  // La auditoría la asigna la API a partir del token, nunca el body. Al crear, updatedDate y modifiedBy son
  // iguales a dateAdded y addedBy, como en los datos del CSV.
  async create(dto: ProductInputDto, user: AuthUser): Promise<ProductResponse> {
    const subcategory = await this.findClassification(
      dto.categoryCode,
      dto.subCategoryCode,
    );
    const now = new Date();
    const product = this.products.create({
      upcCode: dto.upcCode,
      upcDescription: dto.upcDescription ?? null,
      subcategoryCode: subcategory.code,
      subcategory,
      dateAdded: now,
      addedBy: user.email,
      updatedDate: now,
      modifiedBy: user.email,
    });
    return toProductResponse(await this.save(product));
  }

  // PUT con el body completo y la misma validación que crear. Conserva dateAdded y addedBy, y actualiza
  // updatedDate y modifiedBy con el usuario del token.
  async update(
    id: number,
    dto: ProductInputDto,
    user: AuthUser,
  ): Promise<ProductResponse> {
    const product = await this.findEntity(id);
    const subcategory = await this.findClassification(
      dto.categoryCode,
      dto.subCategoryCode,
    );
    product.upcCode = dto.upcCode;
    product.upcDescription = dto.upcDescription ?? null;
    product.subcategoryCode = subcategory.code;
    product.subcategory = subcategory;
    product.updatedDate = new Date();
    product.modifiedBy = user.email;
    return toProductResponse(await this.save(product));
  }

  // Borrado físico (el PDF no pide borrado lógico). Si no afectó filas, el producto no existía.
  async remove(id: number): Promise<void> {
    const { affected } = await this.products.delete({ id });
    if (!affected) {
      throw new NotFoundException(`No existe un producto con el id ${id}`);
    }
  }

  // Con la subcategoría cargada, que es de donde sale categoryCode.
  private async findEntity(id: number): Promise<Product> {
    const product = await this.products.findOne({
      where: { id },
      relations: { subcategory: true },
    });
    if (!product) {
      throw new NotFoundException(`No existe un producto con el id ${id}`);
    }
    return product;
  }

  // Valida, en este orden, que la categoría exista, que la subcategoría exista y que sea de esa categoría.
  // Devuelve la subcategoría para asignarla al producto.
  private async findClassification(
    categoryCode: string,
    subCategoryCode: string,
  ): Promise<Subcategory> {
    if (!(await this.categories.existsBy({ code: categoryCode }))) {
      throw new BadRequestException(`La categoría ${categoryCode} no existe`);
    }
    const subcategory = await this.subcategories.findOneBy({
      code: subCategoryCode,
    });
    if (!subcategory) {
      throw new BadRequestException(
        `La subcategoría ${subCategoryCode} no existe`,
      );
    }
    if (subcategory.categoryCode !== categoryCode) {
      throw new BadRequestException(
        `La subcategoría ${subCategoryCode} no pertenece a la categoría ${categoryCode}`,
      );
    }
    return subcategory;
  }

  // El 409 sale del UNIQUE de la BD y no de una consulta previa: no hay condición de carrera entre consultar
  // y guardar (decisión 9 de la SPEC 00).
  private async save(product: Product): Promise<Product> {
    try {
      return await this.products.save(product);
    } catch (error) {
      if (isDuplicateUpc(error)) {
        throw new ConflictException(
          `Ya existe un producto con el UPC ${product.upcCode}`,
        );
      }
      throw error;
    }
  }
}

// 23505 es unique_violation en PostgreSQL. Se comprueba también el nombre de la restricción, para no
// confundir el UPC con otro UNIQUE que se agregue en el futuro.
export function isDuplicateUpc(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) {
    return false;
  }
  const { code, constraint } = error.driverError as {
    code?: string;
    constraint?: string;
  };
  return code === '23505' && constraint === 'UQ_products_upc_code';
}
