import {
  BadRequestException,
  INestApplication,
  ValidationError,
  ValidationPipe,
} from '@nestjs/common';
import type { Express } from 'express';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { requestIdMiddleware } from './common/request-id.middleware';

// Configuración que comparten main.ts y las pruebas e2e, para que las pruebas usen la misma app que se ejecuta.
export function configureApp(app: INestApplication): void {
  // Detrás del proxy de Railway, req.ip sería la IP del proxy para todos: el límite de login no sería por persona.
  // TRUST_PROXY es la cantidad de saltos de proxy en los que se confía (Railway usa 2: su borde agrega un salto).
  // Sin la variable no se confía en ninguno: sin proxy, confiar en X-Forwarded-For dejaría saltar el límite
  // falseando el header.
  const proxyHops = Number(process.env.TRUST_PROXY ?? 0);
  if (Number.isInteger(proxyHops) && proxyHops > 0) {
    // getInstance() viene tipado como any: es la app de Express que Nest usa por debajo.
    const express = app.getHttpAdapter().getInstance() as Express;
    express.set('trust proxy', proxyHops);
  }
  // Primero el requestId: así lo tiene toda petición, aunque falle en el parser del body o en un guard.
  app.use(requestIdMiddleware);
  // Todos los errores con el mismo formato: statusCode, error, message y requestId.
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // quita del body lo que el DTO no declara...
      forbidNonWhitelisted: true, // ...y en vez de quitarlo en silencio, responde 400
      transform: true,
      exceptionFactory: (errors) => new BadRequestException(toMessages(errors)),
    }),
  );
  // Como lista y no como string: así el paquete cors compara el Origin de la petición y, si no coincide,
  // no manda Access-Control-Allow-Origin. Con un string lo mandaría siempre, venga de donde venga.
  // exposedHeaders: sin eso, el navegador no deja leer X-Total-Count desde otro origen (SPEC 06).
  app.enableCors({
    origin: [process.env.CORS_ORIGIN ?? 'http://localhost:3001'],
    exposedHeaders: ['X-Total-Count'],
  });
}

const AUDIT_FIELD = 'la API asigna las fechas y el usuario a partir del token';

// Campos que el PDF manda en el body y que la API no acepta a propósito. El 400 explica por qué, para que una
// prueba literal del PDF vea que la desviación es deliberada (ver README, "Supuestos y decisiones").
const NOT_ALLOWED_REASONS: Record<string, string> = {
  token: 'el token va en el header Authorization: Bearer',
  dateAdded: AUDIT_FIELD,
  addedBy: AUDIT_FIELD,
  updatedDate: AUDIT_FIELD,
  modifiedBy: AUDIT_FIELD,
};

// Los mensajes de los DTO ya están en español. El de un campo que el DTO no declara lo pone class-validator
// en inglés ("property role should not exist"), así que ese se traduce aquí.
// Sin repetidos: con ?page=abc fallan @IsInt y @Min, que tienen el mismo mensaje.
function toMessages(errors: ValidationError[]): string[] {
  const messages = errors.flatMap((error) =>
    Object.entries(error.constraints ?? {}).map(([rule, message]) =>
      rule === 'whitelistValidation' ? notAllowed(error.property) : message,
    ),
  );
  return [...new Set(messages)];
}

function notAllowed(field: string): string {
  const reason = NOT_ALLOWED_REASONS[field];
  return reason
    ? `El campo ${field} no está permitido: ${reason}`
    : `El campo ${field} no está permitido`;
}
