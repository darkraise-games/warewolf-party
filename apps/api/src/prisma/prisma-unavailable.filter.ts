import { ArgumentsHost, Catch, ServiceUnavailableException } from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import { Prisma } from '@prisma/client';

@Catch(Prisma.PrismaClientKnownRequestError, Prisma.PrismaClientInitializationError)
export class PrismaUnavailableFilter extends BaseExceptionFilter {
  constructor(adapter: HttpAdapterHost) {
    super(adapter.httpAdapter);
  }

  override catch(
    error: Prisma.PrismaClientKnownRequestError | Prisma.PrismaClientInitializationError,
    host: ArgumentsHost,
  ): void {
    const code =
      error instanceof Prisma.PrismaClientKnownRequestError ? error.code : error.errorCode;
    const unavailable = code && ['P1001', 'P1002', 'P1008', 'P1017', 'P2024'].includes(code);
    super.catch(
      unavailable
        ? new ServiceUnavailableException(
            'The service is temporarily unavailable. Please try again.',
          )
        : error,
      host,
    );
  }
}
