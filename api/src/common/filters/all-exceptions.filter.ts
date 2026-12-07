import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Response } from 'express';
import { STATUS_CODES } from 'http';
import { REQUEST_ID_HEADER, RequestWithId } from '../request-id.middleware';

export const UNEXPECTED_ERROR =
  'Ocurrió un error inesperado. Si persiste, reporta este requestId a soporte.';

// Cuerpo de toda respuesta de error de la API.
export interface ErrorBody {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId: string;
}

// Filtro global: todos los errores salen con el mismo formato y con el requestId de la petición.
// En los 5xx el cliente recibe un mensaje genérico, y el detalle (mensaje y stack) va solo al log
// (decisión 10 de la SPEC 00): la respuesta no filtra SQL, rutas ni versiones.
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<RequestWithId>();
    const response = http.getResponse<Response>();

    // Si el error ocurrió antes del middleware, la petición no trae requestId: se genera aquí.
    const requestId = request.requestId ?? randomUUID();
    response.setHeader(REQUEST_ID_HEADER, requestId);

    const statusCode =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const error = STATUS_CODES[statusCode] ?? 'Error';

    if (statusCode >= 500) {
      const { message, stack } =
        exception instanceof Error
          ? exception
          : { message: String(exception), stack: undefined };
      this.logger.error(
        `[${requestId}] ${request.method} ${request.originalUrl}: ${message}`,
        stack,
      );
      this.send(response, {
        statusCode,
        error,
        message: UNEXPECTED_ERROR,
        requestId,
      });
      return;
    }

    // Los 4xx no se registran: son errores del cliente.
    this.send(response, {
      statusCode,
      error,
      message: clientMessage(exception as HttpException),
      requestId,
    });
  }

  private send(response: Response, body: ErrorBody): void {
    response.status(body.statusCode).json(body);
  }
}

// El mensaje de un HttpException: el string con que se creó, o el `message` del objeto (un string[] en los
// errores de validación del body).
function clientMessage(exception: HttpException): string | string[] {
  const payload = exception.getResponse();
  if (typeof payload === 'string') {
    return payload;
  }
  const { message } = payload as { message?: unknown };
  if (typeof message === 'string' || Array.isArray(message)) {
    return message as string | string[];
  }
  return exception.message;
}
