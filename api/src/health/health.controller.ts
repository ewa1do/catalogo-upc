import {
  Controller,
  Get,
  HttpStatus,
  Logger,
  Req,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  HealthCheckResult,
  HealthCheckService,
  HealthIndicatorService,
  TypeOrmHealthIndicator,
} from '@nestjs/terminus';
import type { Response } from 'express';
import { Public } from '../common/decorators/public.decorator';
import type { RequestWithId } from '../common/request-id.middleware';

// Si la BD no responde en este tiempo, el indicador database queda en down.
const DATABASE_TIMEOUT_MS = 1500;

// GET /health (HU-E2): estado de la API y de la conexión a la BD. Lo usa el healthcheck de docker-compose.
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(
    private readonly health: HealthCheckService,
    private readonly indicator: HealthIndicatorService,
    private readonly database: TypeOrmHealthIndicator,
  ) {}

  @Get()
  @Public()
  async check(
    @Req() request: RequestWithId,
    @Res({ passthrough: true }) response: Response,
  ): Promise<HealthCheckResult> {
    try {
      return await this.health.check([
        // Si este handler corre, la API está arriba: el indicador lo dice sin que haya que explicarlo.
        () => this.indicator.check('api').up(),
        () =>
          this.database.pingCheck('database', {
            timeout: DATABASE_TIMEOUT_MS,
          }),
      ]);
    } catch (error) {
      if (!(error instanceof ServiceUnavailableException)) {
        throw error;
      }
      // Terminus lanza el 503 con el resultado completo. El filtro global lo cambiaría por un mensaje genérico,
      // así que se responde aquí: el detalle va al log y el cliente ve qué indicador falló, sin mensajes técnicos.
      const result = error.getResponse() as HealthCheckResult;
      this.logger.error(
        `[${request.requestId}] GET /health: ${JSON.stringify(result.error)}`,
      );
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
      return withoutMessages(result);
    }
  }
}

// Copia del resultado sin el `message` de cada indicador (por ejemplo "timeout of 1500ms exceeded").
function withoutMessages(result: HealthCheckResult): HealthCheckResult {
  const body = structuredClone(result);
  for (const section of [body.info, body.error, body.details]) {
    for (const indicator of Object.values(section ?? {})) {
      delete indicator?.message;
    }
  }
  return body;
}
