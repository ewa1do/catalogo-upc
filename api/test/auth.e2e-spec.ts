import { Controller, Get, INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { hashSync } from 'bcryptjs';
import request from 'supertest';
import { App } from 'supertest/types';
import { configureApp } from '../src/app.setup';
import { JwtPayload } from '../src/auth/auth-user';
import { AuthModule } from '../src/auth/auth.module';
import { Roles } from '../src/common/decorators/roles.decorator';
import { User } from '../src/users/entities/user.entity';
import { UserRole } from '../src/users/user-role.enum';

// Pruebas de punta a punta de login, guards y roles, SIN base de datos: el repositorio de User se
// sustituye por uno en memoria y el secreto se define aquí, sin leer el .env.
const SECRET = 'secreto-e2e';

// Solo existe en estas pruebas: da una ruta sin @Roles y otra solo para admin, antes de que existan los
// endpoints de productos (SPEC 03).
@Controller('test')
class TestController {
  @Get('any')
  any() {
    return { ok: true };
  }

  @Get('admin')
  @Roles(UserRole.Admin)
  admin() {
    return { ok: true };
  }
}

// Hashes bcrypt reales (costo 4 para que las pruebas sean rápidas; el seed usa 10).
const USERS: User[] = [
  {
    id: 1,
    email: 'admin@prueba.local',
    passwordHash: hashSync('Admin123!', 4),
    role: UserRole.Admin,
  },
  {
    id: 2,
    email: 'manager@prueba.local',
    passwordHash: hashSync('Manager123!', 4),
    role: UserRole.Manager,
  },
];

const inMemoryUsers = {
  findOneBy: ({ email }: { email: string }) =>
    Promise.resolve(USERS.find((u) => u.email === email) ?? null),
};

// Cada app tiene su propio contador de intentos de login (el throttler guarda en memoria).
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
    controllers: [TestController],
  })
    .overrideProvider(getRepositoryToken(User))
    .useValue(inMemoryUsers)
    .compile();

  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  return app;
}

// Forma de las respuestas que leen estas pruebas: login correcto o error de Nest.
interface ResponseBody {
  accessToken?: string;
  user?: { id: number; email: string; role: string };
  message?: string | string[];
}

const body = (res: request.Response) => res.body as ResponseBody;

function decode(token: string): {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
} {
  const [header, payload] = token
    .split('.')
    .slice(0, 2)
    .map(
      (part) =>
        JSON.parse(Buffer.from(part, 'base64url').toString()) as Record<
          string,
          unknown
        >,
    );
  return { header, payload };
}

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

describe('POST /auth/login (e2e)', () => {
  let app: INestApplication<App>;

  // Una app por prueba: así ninguna llega al límite de 5 intentos por minuto.
  beforeEach(async () => {
    app = await createApp();
  });
  afterEach(async () => {
    await app.close();
  });

  const login = (payload: object) =>
    request(app.getHttpServer()).post('/auth/login').send(payload);

  it('admin con credenciales correctas: 200 con token, expiresIn y user', async () => {
    const res = await login({
      username: 'admin@prueba.local',
      password: 'Admin123!',
    }).expect(200);

    expect(res.body).toMatchObject({
      expiresIn: '8h',
      user: { id: 1, email: 'admin@prueba.local', role: 'admin' },
    });

    const { header, payload } = decode(body(res).accessToken!);
    expect(header.alg).toBe('HS256');
    expect(Object.keys(payload).sort()).toEqual([
      'email',
      'exp',
      'iat',
      'role',
      'sub',
    ]);
    expect((payload.exp as number) - (payload.iat as number)).toBe(28800);
  });

  it('manager con credenciales correctas: role manager', async () => {
    const res = await login({
      username: 'manager@prueba.local',
      password: 'Manager123!',
    }).expect(200);
    expect(body(res).user?.role).toBe('manager');
  });

  it('clave incorrecta y usuario inexistente dan el mismo 401 exacto', async () => {
    const wrongPassword = await login({
      username: 'admin@prueba.local',
      password: 'otra-clave',
    }).expect(401);
    const unknownUser = await login({
      username: 'nadie@prueba.local',
      password: 'Admin123!',
    }).expect(401);

    // Todo igual salvo el requestId, que es distinto en cada petición (SPEC 03).
    const withoutRequestId = (res: request.Response) => ({
      ...(res.body as object),
      requestId: undefined,
    });
    expect(withoutRequestId(wrongPassword)).toEqual(
      withoutRequestId(unknownUser),
    );
    expect(body(wrongPassword).message).toBe(
      'Usuario o contraseña incorrectos',
    );
  });

  it('username con espacios y mayúsculas: 200', async () => {
    await login({
      username: '  ADMIN@Prueba.local ',
      password: 'Admin123!',
    }).expect(200);
  });

  it('username de solo espacios: 400', async () => {
    const res = await login({ username: '   ', password: 'Admin123!' }).expect(
      400,
    );
    expect(body(res).message).toContain('username es obligatorio');
  });

  it('body sin password: 400', async () => {
    const res = await login({ username: 'admin@prueba.local' }).expect(400);
    expect(body(res).message).toContain('password es obligatorio');
  });

  it('body con un campo extra: 400', async () => {
    const res = await login({
      username: 'admin@prueba.local',
      password: 'Admin123!',
      role: 'admin',
    }).expect(400);
    expect(body(res).message).toContain('El campo role no está permitido');
  });
});

describe('GET /auth/login (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('responde 405 con Allow: POST y no devuelve token aunque las credenciales sean correctas', async () => {
    const res = await request(app.getHttpServer())
      .get('/auth/login')
      .query({ username: 'admin@prueba.local', password: 'Admin123!' })
      .expect(405);

    expect(res.headers.allow).toBe('POST');
    expect(body(res).message).toContain('POST /auth/login');
    expect(body(res).message).toContain('README');
    expect(body(res).accessToken).toBeUndefined();
  });
});

describe('Límite de intentos de login (e2e)', () => {
  let app: INestApplication<App>;

  // App propia: el contador no se comparte con las demás pruebas.
  beforeAll(async () => {
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('el sexto POST en un minuto responde 429, aunque las credenciales sean correctas', async () => {
    const credentials = {
      username: 'admin@prueba.local',
      password: 'Admin123!',
    };
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer())
        .post('/auth/login')
        .send(credentials)
        .expect(200);
    }
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send(credentials)
      .expect(429);
    expect(body(res).message).toBe(
      'Demasiados intentos de inicio de sesión, espera un minuto',
    );
  });
});

// El límite cuenta por req.ip. Con TRUST_PROXY=N, req.ip sale de X-Forwarded-For, contando N saltos desde el
// final (con 1, la última dirección). Sin la variable (local), el header se ignora.
describe('Límite de intentos de login detrás de un proxy (e2e)', () => {
  const credentials = {
    username: 'admin@prueba.local',
    password: 'Admin123!',
  };

  describe('con TRUST_PROXY=1', () => {
    let app: INestApplication<App>;

    // La variable se define antes de crear la app, porque configureApp la lee una sola vez.
    beforeAll(async () => {
      process.env.TRUST_PROXY = '1';
      app = await createApp();
    });
    afterAll(async () => {
      delete process.env.TRUST_PROXY;
      await app.close();
    });

    const loginFrom = (ip: string) =>
      request(app.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', ip)
        .send(credentials);

    it('el límite es por IP: el sexto login desde otra IP da 200 y desde la misma da 429', async () => {
      for (let i = 0; i < 5; i++) {
        await loginFrom('203.0.113.1').expect(200);
      }
      await loginFrom('203.0.113.2').expect(200);
      await loginFrom('203.0.113.1').expect(429);
    });
  });

  // Como en Railway: el borde agrega su propia IP al final de X-Forwarded-For, y la del cliente queda antes.
  describe('con TRUST_PROXY=2', () => {
    let app: INestApplication<App>;

    beforeAll(async () => {
      process.env.TRUST_PROXY = '2';
      app = await createApp();
    });
    afterAll(async () => {
      delete process.env.TRUST_PROXY;
      await app.close();
    });

    const loginFrom = (forwardedFor: string) =>
      request(app.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', forwardedFor)
        .send(credentials);

    it('cuenta por la IP del cliente aunque cambie la del borde, y falsear el header no salta el límite', async () => {
      // El cliente 203.0.113.1 entra cada vez por un borde distinto.
      for (let i = 0; i < 5; i++) {
        await loginFrom(`203.0.113.1, 10.0.0.${i}`).expect(200);
      }
      // Un cliente que manda su propio X-Forwarded-For: el borde agrega después la IP real y la suya.
      await loginFrom('198.51.100.9, 203.0.113.1, 10.0.0.9').expect(429);
      await loginFrom('203.0.113.2, 10.0.0.1').expect(200);
    });
  });

  describe('sin TRUST_PROXY', () => {
    let app: INestApplication<App>;

    beforeAll(async () => {
      delete process.env.TRUST_PROXY;
      app = await createApp();
    });
    afterAll(async () => {
      await app.close();
    });

    const loginFrom = (ip: string) =>
      request(app.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', ip)
        .send(credentials);

    it('falsear X-Forwarded-For no salta el límite: el sexto login desde otra IP da 429', async () => {
      for (let i = 0; i < 5; i++) {
        await loginFrom('203.0.113.1').expect(200);
      }
      await loginFrom('203.0.113.2').expect(429);
    });
  });
});

describe('Guards de token y de rol (e2e)', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;
  let adminToken: string;
  let managerToken: string;

  // Los tokens se firman con JwtService y no con el login, para no gastar intentos.
  beforeAll(async () => {
    app = await createApp();
    jwt = app.get(JwtService);
    adminToken = await jwt.signAsync(ADMIN);
    managerToken = await jwt.signAsync(MANAGER);
  });
  afterAll(async () => {
    await app.close();
  });

  const get = (path: string) => request(app.getHttpServer()).get(path);

  it('GET /auth/me sin token: 401 No autenticado', async () => {
    const res = await get('/auth/me').expect(401);
    expect(body(res).message).toBe('No autenticado');
  });

  it('GET /auth/me con Authorization: Basic: 401 No autenticado', async () => {
    const res = await get('/auth/me')
      .set('Authorization', 'Basic YWRtaW46YWRtaW4=')
      .expect(401);
    expect(body(res).message).toBe('No autenticado');
  });

  it('GET /auth/me con un token alterado: 401 No autenticado', async () => {
    // Se cambia el payload de un token de manager por uno de admin, sin volver a firmar.
    const [header, , signature] = managerToken.split('.');
    const forgedPayload = Buffer.from(JSON.stringify(ADMIN)).toString(
      'base64url',
    );
    const res = await get('/auth/me')
      .set('Authorization', `Bearer ${header}.${forgedPayload}.${signature}`)
      .expect(401);
    expect(body(res).message).toBe('No autenticado');
  });

  it('GET /auth/me con un token sin firma (alg none): 401', async () => {
    const header = Buffer.from(
      JSON.stringify({ alg: 'none', typ: 'JWT' }),
    ).toString('base64url');
    const payload = Buffer.from(JSON.stringify(ADMIN)).toString('base64url');
    await get('/auth/me')
      .set('Authorization', `Bearer ${header}.${payload}.`)
      .expect(401);
  });

  it('un token firmado con otro secreto y enviado con X-Jwt-Secret: 401', async () => {
    const otherSecret = 'secreto-del-atacante';
    const token = await new JwtService({ secret: otherSecret }).signAsync(
      ADMIN,
    );
    const res = await get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Jwt-Secret', otherSecret)
      .expect(401);
    expect(body(res).message).toBe('No autenticado');
  });

  it('un token expirado: 401 con el mensaje de sesión expirada', async () => {
    const now = Math.floor(Date.now() / 1000);
    // Sin signOptions, para poder poner exp a mano en el pasado.
    const token = await new JwtService({ secret: SECRET }).signAsync({
      ...ADMIN,
      iat: now - 3600,
      exp: now - 60,
    });
    const res = await get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
    expect(body(res).message).toBe('La sesión expiró, inicia sesión de nuevo');
  });

  it('GET /auth/me con un token válido: 200 con id, email y role', async () => {
    const res = await get('/auth/me')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(res.body).toEqual({
      id: 1,
      email: 'admin@prueba.local',
      role: 'admin',
    });
  });

  it('manager en una ruta solo para admin: 403', async () => {
    const res = await get('/test/admin')
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(403);
    expect(body(res).message).toBe(
      'No tienes permiso para realizar esta acción',
    );
  });

  it('admin en una ruta solo para admin: 200', async () => {
    await get('/test/admin')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });

  it('manager en una ruta sin @Roles: 200', async () => {
    await get('/test/any')
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(200);
  });

  it('una ruta sin @Roles sigue exigiendo token: 401', async () => {
    await get('/test/any').expect(401);
  });
});

describe('Andamiaje y CORS (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET / ya no existe: 404', async () => {
    // Los guards solo corren en rutas que existen: una ruta inexistente da 404 aun sin token.
    await request(app.getHttpServer()).get('/').expect(404);
  });

  it('el preflight desde el Front devuelve Access-Control-Allow-Origin', async () => {
    const res = await request(app.getHttpServer())
      .options('/auth/login')
      .set('Origin', 'http://localhost:3001')
      .set('Access-Control-Request-Method', 'POST');
    expect(res.headers['access-control-allow-origin']).toBe(
      'http://localhost:3001',
    );
  });

  it('el preflight desde otro origen no devuelve Access-Control-Allow-Origin', async () => {
    const res = await request(app.getHttpServer())
      .options('/auth/login')
      .set('Origin', 'http://evil.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
