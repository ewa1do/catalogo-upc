import { INestApplication, Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmHealthIndicator } from '@nestjs/terminus';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types';
import { configureApp } from '../src/app.setup';
import { AuthModule } from '../src/auth/auth.module';
import { HealthModule } from '../src/health/health.module';
import { User } from '../src/users/entities/user.entity';

// Pruebas de punta a punta de GET /health, SIN base de datos: el indicador de la BD se sustituye por un doble
// que responde up o down según la prueba. AuthModule está para que los guards globales corran como en la app.
const TIMEOUT_MESSAGE = 'timeout of 1500ms exceeded';

let databaseUp = true;

// Igual que TypeOrmHealthIndicator: caído, el indicador trae el mensaje que la respuesta no debe mostrar.
const fakeDatabaseIndicator = {
  pingCheck: (key: string) =>
    Promise.resolve(
      databaseUp
        ? { [key]: { status: 'up' } }
        : { [key]: { status: 'down', message: TIMEOUT_MESSAGE } },
    ),
};

async function createApp(): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: [() => ({ JWT_SECRET: 'secreto-e2e' })],
      }),
      AuthModule,
      HealthModule,
    ],
  })
    .overrideProvider(getRepositoryToken(User))
    .useValue({})
    .overrideProvider(TypeOrmHealthIndicator)
    .useValue(fakeDatabaseIndicator)
    .compile();

  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  return app;
}

describe('GET /health (e2e)', () => {
  let app: INestApplication<App>;
  let logError: jest.SpyInstance;

  beforeAll(async () => {
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    databaseUp = true;
    // Espía el log y lo silencia, para que la salida de las pruebas quede limpia.
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => {
    logError.mockRestore();
  });

  const get = () => request(app.getHttpServer()).get('/health');

  it('con la BD arriba: 200 con api y database en up', async () => {
    const res = await get().expect(200);

    expect(res.body).toEqual({
      status: 'ok',
      info: { api: { status: 'up' }, database: { status: 'up' } },
      error: {},
      details: { api: { status: 'up' }, database: { status: 'up' } },
    });
  });

  it('con la BD caída: 503 con database en down y sin ningún message', async () => {
    databaseUp = false;

    const res = await get().expect(503);

    expect(res.body).toEqual({
      status: 'error',
      info: { api: { status: 'up' } },
      error: { database: { status: 'down' } },
      details: { api: { status: 'up' }, database: { status: 'down' } },
    });
    expect(res.text).not.toContain('message');
  });

  it('con la BD caída: el log tiene el requestId de la respuesta y el error de la BD', async () => {
    databaseUp = false;

    const res = await get().expect(503);

    expect(logError).toHaveBeenCalledTimes(1);
    const [line] = logError.mock.calls[0] as [string];
    expect(line).toContain(res.headers['x-request-id']);
    expect(line).toContain(TIMEOUT_MESSAGE);
  });

  it('es pública: sin token no responde 401', async () => {
    const res = await get();

    expect(res.status).not.toBe(401);
  });

  it('responde con el header X-Request-Id', async () => {
    const res = await get().expect(200);

    expect(res.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });
});
