import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { createErrorResponse } from './common/http/api-response';
import { CORS_METHODS, resolveCorsOrigins } from './config/cors.config';
import { NodeEnvironment } from './config/env.validation';
import { SocketIoAdapter } from './realtime/socket-io.adapter';

export const API_GLOBAL_PREFIX = 'api';

export async function configureApp(
  app: INestApplication,
  config: ConfigService,
): Promise<void> {
  const nodeEnv = config.get<NodeEnvironment>(
    'NODE_ENV',
    NodeEnvironment.Development,
  );
  const corsOrigins = resolveCorsOrigins(
    config.get<string>('CORS_ORIGINS'),
    nodeEnv,
  );

  app.setGlobalPrefix(API_GLOBAL_PREFIX);
  app.enableCors({
    origin: corsOrigins,
    methods: CORS_METHODS,
  });
  app.useWebSocketAdapter(new SocketIoAdapter(app, corsOrigins));
  app.enableShutdownHooks();

  await app.init();

  // Nest's JSON 404 handler only covers the global prefix. This fallback keeps
  // all unmatched routes JSON as well, instead of Express' default HTML page.
  app.getHttpAdapter().setNotFoundHandler?.((req: Request, res: Response) => {
    res
      .status(404)
      .json(
        createErrorResponse(`Cannot ${req.method} ${req.originalUrl}`, 404),
      );
  });
}
