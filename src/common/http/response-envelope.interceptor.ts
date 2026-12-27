import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiResponse, createSuccessResponse } from './api-response';
import { RESPONSE_MESSAGE_KEY } from './response-message.decorator';

@Injectable()
export class ResponseEnvelopeInterceptor<T> implements NestInterceptor<
  T,
  ApiResponse<T> | undefined
> {
  constructor(private readonly reflector: Reflector) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiResponse<T> | undefined> {
    if (context.getType() !== 'http') {
      return next.handle() as Observable<ApiResponse<T> | undefined>;
    }

    const response = context.switchToHttp().getResponse<Response>();
    const message = this.reflector.getAllAndOverride<string>(
      RESPONSE_MESSAGE_KEY,
      [context.getHandler(), context.getClass()],
    );

    return next.handle().pipe(
      map((data) => {
        const statusCode = response.statusCode;

        if (statusCode === 204) {
          return undefined;
        }

        return createSuccessResponse(
          data,
          message ?? defaultMessageFor(statusCode),
          statusCode,
        );
      }),
    );
  }
}

function defaultMessageFor(statusCode: number): string {
  switch (statusCode) {
    case 201:
      return 'Created';
    case 202:
      return 'Accepted';
    default:
      return 'OK';
  }
}
