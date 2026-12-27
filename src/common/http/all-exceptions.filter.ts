import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { createErrorResponse } from './api-response';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let data: unknown = {};

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const payload = exception.getResponse();

      if (typeof payload === 'string') {
        message = payload;
      } else if (payload && typeof payload === 'object') {
        const record = payload as Record<string, unknown>;

        if (Array.isArray(record.message)) {
          message = 'Validation failed';
          data = { errors: record.message };
        } else if (typeof record.message === 'string') {
          const details: Record<string, unknown> = { ...record };
          delete details.message;
          delete details.error;
          delete details.statusCode;

          message = record.message;
          data = details;
        } else {
          message = exception.message;
          data = record;
        }
      } else {
        message = exception.message;
      }
    } else {
      this.logger.error(
        `Unhandled exception on ${request.method} ${request.originalUrl}: ${
          exception instanceof Error ? exception.message : String(exception)
        }`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    response
      .status(statusCode)
      .json(createErrorResponse(message, statusCode, data));
  }
}
