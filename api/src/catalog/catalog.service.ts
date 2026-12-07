import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Category } from './entities/category.entity';
import { Subcategory } from './entities/subcategory.entity';

export interface CategoryResponse {
  code: string;
  name: string | null;
}

export interface SubcategoryResponse {
  code: string;
  categoryCode: string;
  name: string | null;
}

// Solo lectura: el PDF no pide CRUD de categorías. El Front usa estos datos para los selects dependientes.
@Injectable()
export class CatalogService {
  constructor(
    @InjectRepository(Category)
    private readonly categories: Repository<Category>,
    @InjectRepository(Subcategory)
    private readonly subcategories: Repository<Subcategory>,
  ) {}

  async findCategories(): Promise<CategoryResponse[]> {
    const categories = await this.categories.find({ order: { code: 'ASC' } });
    return categories.map(({ code, name }) => ({ code, name }));
  }

  // 404 si la categoría no existe: así se distingue "no existe" de "no tiene subcategorías".
  async findSubcategories(
    categoryCode: string,
  ): Promise<SubcategoryResponse[]> {
    // Igual que la carga y el body de productos: "beb" es "BEB".
    const code = categoryCode.trim().toUpperCase();
    if (!(await this.categories.existsBy({ code }))) {
      throw new NotFoundException(`No existe la categoría ${code}`);
    }
    const subcategories = await this.subcategories.find({
      where: { categoryCode: code },
      order: { code: 'ASC' },
    });
    return subcategories.map(({ code, categoryCode, name }) => ({
      code,
      categoryCode,
      name,
    }));
  }
}
