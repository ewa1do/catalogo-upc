import { Product } from './entities/product.entity';

// Producto plano con los nombres del PDF. La entidad nunca se devuelve tal cual.
export interface ProductResponse {
  id: number;
  upcCode: string;
  upcDescription: string | null;
  categoryCode: string;
  subCategoryCode: string;
  dateAdded: string;
  updatedDate: string | null;
  addedBy: string;
  modifiedBy: string | null;
}

// Necesita la relación subcategory cargada: la categoría sale de ella, no se guarda en el producto.
export function toProductResponse(product: Product): ProductResponse {
  return {
    id: product.id,
    upcCode: product.upcCode,
    upcDescription: product.upcDescription,
    categoryCode: product.subcategory.categoryCode,
    subCategoryCode: product.subcategoryCode,
    dateAdded: toUtc(product.dateAdded),
    updatedDate: product.updatedDate ? toUtc(product.updatedDate) : null,
    addedBy: product.addedBy,
    modifiedBy: product.modifiedBy,
  };
}

// UTC sin milisegundos: 2025-11-26T17:03:38Z.
function toUtc(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}
