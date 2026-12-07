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
import { ProductInputDto } from './dto/product-input.dto';
import { Product } from './entities/product.entity';
import { ProductResponse, toProductResponse } from './product-response';

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(Category)
    private readonly categories: Repository<Category>,
    @InjectRepository(Subcategory)
    private readonly subcategories: Repository<Subcategory>,
  ) {}

  // Todos, sin paginar: el PDF pide "todos" y son unos 110 (ver README, "Supuestos y decisiones").
  async findAll(): Promise<ProductResponse[]> {
    const products = await this.products.find({
      relations: { subcategory: true },
      order: { id: 'ASC' },
    });
    return products.map(toProductResponse);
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
