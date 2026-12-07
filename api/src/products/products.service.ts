import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Product } from './entities/product.entity';
import { ProductResponse, toProductResponse } from './product-response';

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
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
}
