import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError } from 'typeorm';
import { AuthUser } from '../auth/auth-user';
import { Category } from '../catalog/entities/category.entity';
import { Subcategory } from '../catalog/entities/subcategory.entity';
import { UserRole } from '../users/user-role.enum';
import { ProductInputDto } from './dto/product-input.dto';
import { Product } from './entities/product.entity';
import { isDuplicateUpc, ProductsService } from './products.service';

// Error que lanza TypeORM cuando PostgreSQL rechaza el INSERT o el UPDATE.
function queryFailed(code: string, constraint: string): QueryFailedError {
  return new QueryFailedError(
    'INSERT INTO "products" ...',
    [],
    Object.assign(new Error('duplicate key value'), { code, constraint }),
  );
}

const SUBCATEGORIES: Subcategory[] = [
  { code: 'BEB-ENE', categoryCode: 'BEB', name: null } as Subcategory,
  { code: 'LAC-LEC', categoryCode: 'LAC', name: null } as Subcategory,
];
const CATEGORY_CODES = ['BEB', 'LAC'];

const ADMIN: AuthUser = {
  id: 1,
  email: 'admin@prueba.local',
  role: UserRole.Admin,
};

const VALID_INPUT: ProductInputDto = {
  upcCode: '795106933306',
  upcDescription: 'Bebida Energizante',
  categoryCode: 'BEB',
  subCategoryCode: 'BEB-ENE',
};

// Producto del CSV: lo creó y lo modificó otra persona, y sus fechas traen milisegundos.
function csvProduct(): Product {
  return {
    id: 1,
    upcCode: '010433218194',
    upcDescription: 'Agua Mineral 1.5L',
    subcategoryCode: 'BEB-ENE',
    subcategory: SUBCATEGORIES[0],
    dateAdded: new Date('2025-11-26T17:03:38.123Z'),
    updatedDate: new Date('2025-11-30T17:03:38.456Z'),
    addedBy: 'dhernandez',
    modifiedBy: 'kmartinez',
  };
}

describe('ProductsService', () => {
  let service: ProductsService;
  let stored: Product | null;

  // Repositorios simulados: un solo producto guardado, y el catálogo de arriba.
  // Doble del query builder de findAll: registra las llamadas y devuelve el producto guardado. Cada método
  // devuelve el mismo objeto, como el builder real, para poder encadenarlos.
  const qb: Record<
    | 'leftJoinAndSelect'
    | 'where'
    | 'addOrderBy'
    | 'offset'
    | 'limit'
    | 'getManyAndCount',
    jest.Mock
  > = {
    leftJoinAndSelect: jest.fn(() => qb),
    where: jest.fn(() => qb),
    addOrderBy: jest.fn(() => qb),
    offset: jest.fn(() => qb),
    limit: jest.fn(() => qb),
    getManyAndCount: jest.fn(() => Promise.resolve([[stored], 112])),
  };

  const products = {
    createQueryBuilder: jest.fn(() => qb),
    findOne: jest.fn(({ where }: { where: { id: number } }) =>
      Promise.resolve(stored?.id === where.id ? stored : null),
    ),
    create: jest.fn((data: Partial<Product>) => ({ ...data }) as Product),
    save: jest.fn((product: Product) =>
      Promise.resolve({ ...product, id: product.id ?? 2 }),
    ),
    delete: jest.fn(({ id }: { id: number }) =>
      Promise.resolve({ affected: stored?.id === id ? 1 : 0 }),
    ),
  };
  const categories = {
    existsBy: jest.fn(({ code }: { code: string }) =>
      Promise.resolve(CATEGORY_CODES.includes(code)),
    ),
  };
  const subcategories = {
    findOneBy: jest.fn(({ code }: { code: string }) =>
      Promise.resolve(SUBCATEGORIES.find((s) => s.code === code) ?? null),
    ),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    stored = csvProduct();

    const moduleRef = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: getRepositoryToken(Product), useValue: products },
        { provide: getRepositoryToken(Category), useValue: categories },
        { provide: getRepositoryToken(Subcategory), useValue: subcategories },
      ],
    }).compile();
    service = moduleRef.get(ProductsService);
  });

  describe('create', () => {
    it('asigna la auditoría desde el usuario, con updatedDate igual a dateAdded', async () => {
      const product = await service.create(VALID_INPUT, ADMIN);

      expect(product).toMatchObject({
        upcCode: '795106933306',
        categoryCode: 'BEB',
        subCategoryCode: 'BEB-ENE',
        addedBy: 'admin@prueba.local',
        modifiedBy: 'admin@prueba.local',
      });
      expect(product.updatedDate).toBe(product.dateAdded);
    });

    it('sin descripción la guarda como null', async () => {
      const product = await service.create(
        { ...VALID_INPUT, upcDescription: undefined },
        ADMIN,
      );
      expect(product.upcDescription).toBeNull();
    });

    it('categoría inexistente: 400', async () => {
      await expect(
        service.create({ ...VALID_INPUT, categoryCode: 'XYZ' }, ADMIN),
      ).rejects.toThrow(new BadRequestException('La categoría XYZ no existe'));
      expect(products.save).not.toHaveBeenCalled();
    });

    it('subcategoría inexistente: 400', async () => {
      await expect(
        service.create({ ...VALID_INPUT, subCategoryCode: 'BEB-XXX' }, ADMIN),
      ).rejects.toThrow(
        new BadRequestException('La subcategoría BEB-XXX no existe'),
      );
    });

    it('subcategoría de otra categoría: 400', async () => {
      await expect(
        service.create({ ...VALID_INPUT, subCategoryCode: 'LAC-LEC' }, ADMIN),
      ).rejects.toThrow(
        new BadRequestException(
          'La subcategoría LAC-LEC no pertenece a la categoría BEB',
        ),
      );
    });

    it('el error 23505 del UPC se convierte en 409', async () => {
      products.save.mockRejectedValueOnce(
        queryFailed('23505', 'UQ_products_upc_code'),
      );
      await expect(service.create(VALID_INPUT, ADMIN)).rejects.toThrow(
        new ConflictException('Ya existe un producto con el UPC 795106933306'),
      );
    });

    it('cualquier otro error de la BD sigue de largo (terminará en un 500)', async () => {
      const error = queryFailed('23503', 'FK_products_subcategory');
      products.save.mockRejectedValueOnce(error);
      await expect(service.create(VALID_INPUT, ADMIN)).rejects.toBe(error);
    });
  });

  describe('isDuplicateUpc', () => {
    it('solo es true con el código 23505 y la restricción del UPC', () => {
      expect(isDuplicateUpc(queryFailed('23505', 'UQ_products_upc_code'))).toBe(
        true,
      );
      expect(isDuplicateUpc(queryFailed('23505', 'UQ_otra_columna'))).toBe(
        false,
      );
      expect(isDuplicateUpc(new Error('23505'))).toBe(false);
    });
  });

  describe('findOne', () => {
    it('devuelve las fechas en UTC sin milisegundos y conserva el cero del UPC', async () => {
      const product = await service.findOne(1);
      expect(product).toEqual({
        id: 1,
        upcCode: '010433218194',
        upcDescription: 'Agua Mineral 1.5L',
        categoryCode: 'BEB',
        subCategoryCode: 'BEB-ENE',
        dateAdded: '2025-11-26T17:03:38Z',
        updatedDate: '2025-11-30T17:03:38Z',
        addedBy: 'dhernandez',
        modifiedBy: 'kmartinez',
      });
    });

    it('id inexistente: 404', async () => {
      await expect(service.findOne(999)).rejects.toThrow(
        new NotFoundException('No existe un producto con el id 999'),
      );
    });
  });

  describe('findAll', () => {
    // Los ORDER BY en el orden en que se agregaron.
    const orderBy = () => qb.addOrderBy.mock.calls as unknown[][];

    it('sin query: todos por id, sin WHERE ni paginación, y el total', async () => {
      const result = await service.findAll();

      expect(result.total).toBe(112);
      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toMatchObject({ id: 1, categoryCode: 'BEB' });
      expect(qb.leftJoinAndSelect).toHaveBeenCalledWith('p.subcategory', 's');
      expect(orderBy()).toEqual([['p.id', 'ASC', undefined]]);
      expect(qb.where).not.toHaveBeenCalled();
      expect(qb.offset).not.toHaveBeenCalled();
      expect(qb.limit).not.toHaveBeenCalled();
    });

    it('limit=20 y page=3: salta 40 y toma 20', async () => {
      await service.findAll({ limit: 20, page: 3 });

      expect(qb.offset).toHaveBeenCalledWith(40);
      expect(qb.limit).toHaveBeenCalledWith(20);
    });

    it('limit sin page: la primera página', async () => {
      await service.findAll({ limit: 10 });

      expect(qb.offset).toHaveBeenCalledWith(0);
      expect(qb.limit).toHaveBeenCalledWith(10);
    });

    it('page sin limit se ignora: todos', async () => {
      await service.findAll({ page: 3 });

      expect(qb.offset).not.toHaveBeenCalled();
      expect(qb.limit).not.toHaveBeenCalled();
    });

    it.each([
      [
        'updated_desc',
        [
          ['COALESCE(p.updated_date, p.date_added)', 'DESC', undefined],
          ['p.id', 'DESC', undefined],
        ],
      ],
      [
        'updated_asc',
        [
          ['COALESCE(p.updated_date, p.date_added)', 'ASC', undefined],
          ['p.id', 'ASC', undefined],
        ],
      ],
      [
        'description_asc',
        [
          ['p.upc_description', 'ASC', 'NULLS LAST'],
          ['p.id', 'ASC', undefined],
        ],
      ],
      [
        'description_desc',
        [
          ['p.upc_description', 'DESC', 'NULLS LAST'],
          ['p.id', 'DESC', undefined],
        ],
      ],
    ] as const)(
      'sort=%s: su ORDER BY y desempate por id',
      async (sort, expected) => {
        await service.findAll({ sort });

        expect(orderBy()).toEqual(expected);
      },
    );

    it('q agrega el WHERE por UPC o descripción con el patrón', async () => {
      await service.findAll({ q: 'Maíz' });

      expect(qb.where).toHaveBeenCalledWith(
        "p.upc_code LIKE :pattern OR lower(translate(p.upc_description, 'ÁÉÍÓÚÜáéíóúü', 'AEIOUUaeiouu')) LIKE :pattern",
        { pattern: '%maiz%' },
      );
    });

    it('q vacío no filtra', async () => {
      await service.findAll({ q: '' });

      expect(qb.where).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('conserva dateAdded y addedBy, y actualiza updatedDate y modifiedBy', async () => {
      const product = await service.update(
        1,
        { ...VALID_INPUT, upcCode: '010433218194' },
        ADMIN,
      );

      expect(product.dateAdded).toBe('2025-11-26T17:03:38Z');
      expect(product.addedBy).toBe('dhernandez');
      expect(product.modifiedBy).toBe('admin@prueba.local');
      expect(product.updatedDate).not.toBe('2025-11-30T17:03:38Z');
      expect(product.upcDescription).toBe('Bebida Energizante');
    });

    it('id inexistente: 404 sin guardar nada', async () => {
      await expect(service.update(999, VALID_INPUT, ADMIN)).rejects.toThrow(
        new NotFoundException('No existe un producto con el id 999'),
      );
      expect(products.save).not.toHaveBeenCalled();
    });

    it('subcategoría de otra categoría: 400', async () => {
      await expect(
        service.update(
          1,
          { ...VALID_INPUT, subCategoryCode: 'LAC-LEC' },
          ADMIN,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('remove', () => {
    it('borra un producto existente', async () => {
      await expect(service.remove(1)).resolves.toBeUndefined();
      expect(products.delete).toHaveBeenCalledWith({ id: 1 });
    });

    it('id inexistente: 404', async () => {
      await expect(service.remove(999)).rejects.toThrow(
        new NotFoundException('No existe un producto con el id 999'),
      );
    });
  });
});
