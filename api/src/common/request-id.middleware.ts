import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';

export const REQUEST_ID_HEADER = 'X-Request-Id';

export type RequestWithId = Request & { requestId?: string };

// Le da a cada petición un id único, que va en el header X-Request-Id de la respuesta y en el cuerpo de los
// errores. Con ese id, soporte encuentra en el log el detalle de un 500.
// El X-Request-Id que mande el cliente se ignora: un cliente no puede inyectar valores en el log.
export function requestIdMiddleware(
  request: RequestWithId,
  response: Response,
  next: NextFunction,
): void {
  request.requestId = randomUUID();
  response.setHeader(REQUEST_ID_HEADER, request.requestId);
  next();
}
