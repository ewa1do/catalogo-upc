import { INestApplication, Logger, NotFoundException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { hashSync } from 'bcryptjs';
import request from 'supertest';
import { App } from 'supertest/types';
import { configureApp } from '../src/app.setup';
import { AuthUser, JwtPayload } from '../src/auth/auth-user';
import { AuthModule } from '../src/auth/auth.module';
import { CatalogController } from '../src/catalog/catalog.controller';
import { CatalogService } from '../src/catalog/catalog.service';
import { UNEXPECTED_ERROR } from '../src/common/filters/all-exceptions.filter';
import { ListProductsQueryDto } from '../src/products/dto/list-products-query.dto';
import { ProductInputDto } from '../src/products/dto/product-input.dto';
import { ProductResponse } from '../src/products/product-response';
import { ProductsController } from '../src/products/products.controller';
import { ProductsService } from '../src/products/products.service';
import { User } from '../src/users/entities/user.entity';
import { UserRole } from '../src/users/user-role.enum';

// Pruebas de punta a punta de productos, categorías y el filtro de errores, SIN base de datos: los servicios
// se sustituyen por dobles en memoria. Prueban lo que hay entre la petición y el servicio: guards, roles,
// validación del body, ParseIdPipe, el 405 y el formato de los errores. Lo de la BD lo prueban las unitarias.
const SECRET = 'secreto-e2e';

// Con este id, el doble de ProductsService falla como fallaría la BD sin la tabla.
const FAILING_ID = 500;
const DB_ERROR = 'relation "products" does not exist';

const PRODUCT: ProductResponse = {
  id: 1,
  upcCode: '010433218194',
  upcDescription: 'Agua Mineral 1.5L',
  categoryCode: 'BEB',
  subCategoryCode: 'BEB-AGU',
  dateAdded: '2026-03-10T15:20:00Z',
  updatedDate: '2026-04-02T18:45:00Z',
  addedBy: 'mrivera',
  modifiedBy: 'mrivera',
};

function notFound(id: number): never {
  throw new NotFoundException(`No existe un producto con el id ${id}`);
}

// La última query que recibió findAll, para ver qué llega al servicio después del ValidationPipe.
let lastQuery: ListProductsQueryDto | undefined;

const fakeProductsService = {
  findAll: (query: ListProductsQueryDto) => {
    lastQuery = query;
    return Promise.resolve({ items: [PRODUCT], total: 1 });
  },
  findOne: (id: number) => {
    if (id === FAILING_ID) {
      return Promise.reject(new Error(DB_ERROR));
    }
    return id === PRODUCT.id ? Promise.resolve(PRODUCT) : notFound(id);
  },
  // Devuelve lo que recibió, para ver la normalización del body.
  create: (dto: ProductInputDto, user: AuthUser) =>
    Promise.resolve({
      ...PRODUCT,
      id: 2,
      ...dto,
      addedBy: user.email,
      modifiedBy: user.email,
    }),
  update: (id: number, dto: ProductInputDto, user: AuthUser) =>
    id === PRODUCT.id
      ? Promise.resolve({ ...PRODUCT, ...dto, modifiedBy: user.email })
      : notFound(id),
  remove: (id: number) =>
    id === PRODUCT.id ? Promise.resolve() : notFound(id),
};

const fakeCatalogService = {
  findCategories: () => Promise.resolve([{ code: 'BEB', name: null }]),
  findSubcategories: (code: string) =>
    code === 'BEB'
      ? Promise.resolve([{ code: 'BEB-AGU', categoryCode: 'BEB', name: null }])
      : Promise.reject(new NotFoundException(`No existe la categoría ${code}`)),
};

// Usuarios para el login (solo lo usa la prueba del 429). Costo 4 para que sea rápido.
const USERS: User[] = [
  {
    id: 1,
    email: 'admin@prueba.local',
    passwordHash: hashSync('Admin123!', 4),
    role: UserRole.Admin,
  },
];

const ADMIN: JwtPayload = {
  sub: 1,
  email: 'admin@prueba.local',
  role: UserRole.Admin,
};
const MANAGER: JwtPayload = {
  sub: 2,
  email: 'manager@prueba.local',
  role: UserRole.Manager,
};

const VALID_BODY = {
  upcCode: '795106933306',
  upcDescription: 'Bebida Energizante',
  categoryCode: 'BEB',
  subCategoryCode: 'BEB-ENE',
};

interface ResponseBody {
  statusCode?: number;
  error?: string;
  message?: string | string[];
  requestId?: string;
  categoryCode?: string;
  subCategoryCode?: string;
  addedBy?: string;
}

const body = (res: request.Response) => res.body as ResponseBody;

// Todo error tiene el formato común, y el requestId del cuerpo es el del header.
function expectErrorFormat(res: request.Response, statusCode: number): void {
  expect(Object.keys(res.body as object).sort()).toEqual([
    'error',
    'message',
    'requestId',
    'statusCode',
  ]);
  expect(body(res).statusCode).toBe(statusCode);
  expect(body(res).requestId).toBe(res.headers['x-request-id']);
}

async function createApp(): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: [() => ({ JWT_SECRET: SECRET, JWT_EXPIRES_IN: '8h' })],
      }),
      AuthModule,
    ],
    controllers: [ProductsController, CatalogController],
    providers: [
      { provide: ProductsService, useValue: fakeProductsService },
      { provide: CatalogService, useValue: fakeCatalogService },
    ],
  })
    .overrideProvider(getRepositoryToken(User))
    .useValue({
      findOneBy: ({ email }: { email: string }) =>
        Promise.resolve(USERS.find((u) => u.email === email) ?? null),
    })
    .compile();

  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  return app;
}

describe('Productos y categorías (e2e)', () => {
  let app: INestApplication<App>;
  let adminToken: string;
  let managerToken: string;

  beforeAll(async () => {
    app = await createApp();
    const jwt = app.get(JwtService);
    adminToken = await jwt.signAsync(ADMIN);
    managerToken = await jwt.signAsync(MANAGER);
  });
  afterAll(async () => {
    await app.close();
  });

  const server = () => app.getHttpServer();
  const asAdmin = (req: request.Test) =>
    req.set('Authorization', `Bearer ${adminToken}`);
  const asManager = (req: request.Test) =>
    req.set('Authorization', `Bearer ${managerToken}`);

  // Orden, búsqueda y paginación (SPEC 06). El body sigue siendo el arreglo, y el total va en X-Total-Count.
  describe('GET /products con query', () => {
    it('sin parámetros: 200 con el arreglo y X-Total-Count', async () => {
      const res = await asManager(request(server()).get('/products')).expect(
        200,
      );

      expect(res.body).toEqual([PRODUCT]);
      expect(res.headers['x-total-count']).toBe('1');
    });

    it('la query llega al servicio con limit y page numéricos', async () => {
      await asManager(
        request(server()).get(
          '/products?limit=20&page=2&sort=description_asc&q=%20agua%20',
        ),
      ).expect(200);

      expect(lastQuery).toEqual({
        limit: 20,
        page: 2,
        sort: 'description_asc',
        q: 'agua',
      });
    });

    it.each([
      ['limit=37', 'limit debe ser 10, 20, 50 o 100. Para ver todos, omítelo'],
      [
        'sort=price',
        'sort debe ser uno de: updated_desc, updated_asc, description_asc, description_desc',
      ],
      ['page=0', 'page debe ser un entero mayor o igual a 1'],
      ['foo=1', 'El campo foo no está permitido'],
    ])('?%s: 400 con el mensaje y requestId', async (query, message) => {
      const res = await asManager(
        request(server()).get(`/products?${query}`),
      ).expect(400);

      expectErrorFormat(res, 400);
      expect(body(res).message).toEqual([message]);
    });

    it('CORS expone X-Total-Count al Front', async () => {
      const res = await asManager(
        request(server())
          .get('/products')
          .set('Origin', 'http://localhost:3001'),
      ).expect(200);

      expect(res.headers['access-control-allow-origin']).toBe(
        'http://localhost:3001',
      );
      expect(res.headers['access-control-expose-headers']).toBe(
        'X-Total-Count',
      );
    });
  });

  describe('sin token', () => {
    it.each(['/products', '/products/1', '/categories'])(
      'GET %s: 401',
      async (path) => {
        const res = await request(server()).get(path).expect(401);
        expectErrorFormat(res, 401);
      },
    );
  });

  describe('manager', () => {
    it('GET /products: 200 con el listado', async () => {
      const res = await asManager(request(server()).get('/products')).expect(
        200,
      );
      expect(res.body).toEqual([PRODUCT]);
    });

    it('GET /products/1: 200', async () => {
      await asManager(request(server()).get('/products/1')).expect(200);
    });

    it('GET /categories y GET /categories/BEB/subcategories: 200', async () => {
      await asManager(request(server()).get('/categories')).expect(200);
      await asManager(
        request(server()).get('/categories/BEB/subcategories'),
      ).expect(200);
    });

    it('POST, PUT y DELETE: 403', async () => {
      const responses = await Promise.all([
        asManager(request(server()).post('/products')).send(VALID_BODY),
        asManager(request(server()).put('/products/1')).send(VALID_BODY),
        asManager(request(server()).delete('/products/1')),
      ]);
      for (const res of responses) {
        expect(res.status).toBe(403);
        expectErrorFormat(res, 403);
        expect(body(res).message).toBe(
          'No tienes permiso para realizar esta acción',
        );
      }
    });
  });

  describe('admin', () => {
    it('POST /products: 201, con los códigos normalizados y addedBy del token', async () => {
      const res = await asAdmin(request(server()).post('/products'))
        .send({
          ...VALID_BODY,
          categoryCode: ' beb ',
          subCategoryCode: 'beb-ene',
        })
        .expect(201);
      expect(body(res)).toMatchObject({
        categoryCode: 'BEB',
        subCategoryCode: 'BEB-ENE',
        addedBy: 'admin@prueba.local',
      });
    });

    it('PUT /products/1: 200', async () => {
      await asAdmin(request(server()).put('/products/1'))
        .send(VALID_BODY)
        .expect(200);
    });

    it('DELETE /products/1: 204 sin cuerpo', async () => {
      const res = await asAdmin(request(server()).delete('/products/1')).expect(
        204,
      );
      expect(res.text).toBe('');
    });

    it('DELETE /products/999: 404', async () => {
      const res = await asAdmin(
        request(server()).delete('/products/999'),
      ).expect(404);
      expectErrorFormat(res, 404);
      expect(body(res).message).toBe('No existe un producto con el id 999');
    });
  });

  describe('validación', () => {
    it('body sin upcCode: 400 con el mensaje del campo', async () => {
      const { categoryCode, subCategoryCode } = VALID_BODY;
      const res = await asAdmin(request(server()).post('/products'))
        .send({ categoryCode, subCategoryCode })
        .expect(400);
      expectErrorFormat(res, 400);
      expect(body(res).message).toContain('upcCode es obligatorio');
    });

    it('upcCode de 5 dígitos: 400', async () => {
      const res = await asAdmin(request(server()).post('/products'))
        .send({ ...VALID_BODY, upcCode: '12345' })
        .expect(400);
      expect(body(res).message).toEqual([
        'upcCode debe tener exactamente 12 dígitos',
      ]);
    });

    it('token en el body: 400 que remite a Authorization: Bearer', async () => {
      const res = await asAdmin(request(server()).post('/products'))
        .send({ ...VALID_BODY, token: 'x' })
        .expect(400);
      expect(body(res).message).toEqual([
        'El campo token no está permitido: el token va en el header Authorization: Bearer',
      ]);
    });

    it('addedBy en el body: 400 con el mensaje de auditoría', async () => {
      const res = await asAdmin(request(server()).put('/products/1'))
        .send({ ...VALID_BODY, addedBy: 'x' })
        .expect(400);
      expect(body(res).message).toEqual([
        'El campo addedBy no está permitido: la API asigna las fechas y el usuario a partir del token',
      ]);
    });

    it.each(['abc', '0', '-1', '1.5', '2147483648'])(
      'id %s: 400',
      async (id) => {
        const res = await asAdmin(
          request(server()).get(`/products/${id}`),
        ).expect(400);
        expectErrorFormat(res, 400);
        expect(body(res).message).toBe(
          'El id debe ser un número entero positivo',
        );
      },
    );

    it('GET /products/999: 404', async () => {
      const res = await asAdmin(request(server()).get('/products/999')).expect(
        404,
      );
      expect(body(res).message).toBe('No existe un producto con el id 999');
    });

    it('GET /categories/XYZ/subcategories: 404', async () => {
      const res = await asAdmin(
        request(server()).get('/categories/XYZ/subcategories'),
      ).expect(404);
      expectErrorFormat(res, 404);
      expect(body(res).message).toBe('No existe la categoría XYZ');
    });
  });

  describe('GET /products/:id/delete', () => {
    it('sin token: 405 con Allow: DELETE y el mensaje que remite al README', async () => {
      const res = await request(server()).get('/products/1/delete').expect(405);
      expectErrorFormat(res, 405);
      expect(res.headers.allow).toBe('DELETE');
      expect(body(res).message).toContain('DELETE /products/:id');
      expect(body(res).message).toContain('README');
    });
  });

  describe('requestId y errores inesperados', () => {
    let logError: jest.SpyInstance;

    beforeEach(() => {
      // Espía el log y lo silencia, para que la salida de las pruebas quede limpia.
      logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    });
    afterEach(() => {
      logError.mockRestore();
    });

    it('un error no previsto: 500 genérico, sin el texto original, y el detalle en el log', async () => {
      const res = await asAdmin(
        request(server()).get(`/products/${FAILING_ID}`),
      ).expect(500);

      expectErrorFormat(res, 500);
      expect(body(res).message).toBe(UNEXPECTED_ERROR);
      expect(res.text).not.toContain(DB_ERROR);

      // Una línea con el mismo requestId, el mensaje original y el stack.
      expect(logError).toHaveBeenCalledTimes(1);
      const [line, stack] = logError.mock.calls[0] as [string, string];
      expect(line).toContain(body(res).requestId);
      expect(line).toContain(DB_ERROR);
      expect(stack).toContain('Error: relation');
    });

    it('una respuesta 200 también lleva X-Request-Id', async () => {
      const res = await asManager(request(server()).get('/products')).expect(
        200,
      );
      expect(res.headers['x-request-id']).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      );
    });

    it('el X-Request-Id del cliente se ignora', async () => {
      const res = await request(server())
        .get('/products')
        .set('X-Request-Id', 'abc')
        .expect(401);
      expect(body(res).requestId).not.toBe('abc');
      expect(res.headers['x-request-id']).not.toBe('abc');
    });

    it('un 4xx no se registra en el log', async () => {
      await asAdmin(request(server()).get('/products/999')).expect(404);
      expect(logError).not.toHaveBeenCalled();
    });
  });
});

describe('Formato común en los errores del login (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('el 405 de GET /auth/login y el 429 del límite de intentos traen requestId', async () => {
    const getLogin = await request(app.getHttpServer())
      .get('/auth/login')
      .expect(405);
    expectErrorFormat(getLogin, 405);

    const credentials = { username: 'admin@prueba.local', password: 'x' };
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer())
        .post('/auth/login')
        .send(credentials)
        .expect(401);
    }
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send(credentials)
      .expect(429);
    expectErrorFormat(res, 429);
  });
});
