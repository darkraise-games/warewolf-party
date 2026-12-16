import { Logger, type ArgumentsHost } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Prisma } from '@prisma/client';

import { PrismaUnavailableFilter } from './prisma-unavailable.filter';

it.each([
  ['P1001', 503],
  ['P1002', 503],
  ['P1008', 503],
  ['P1017', 503],
  ['P2024', 503],
  ['P2002', 500],
  ['P2028', 500],
])('returns an honest HTTP status for Prisma %s', (code, expected) => {
  const adapter = { reply: jest.fn(), isHeadersSent: () => false };
  const response = {};
  const host = {
    getArgByIndex: () => ({}),
    switchToHttp: () => ({ getResponse: () => response }),
  } as unknown as ArgumentsHost;
  const filter = new PrismaUnavailableFilter({
    httpAdapter: adapter,
  } as unknown as HttpAdapterHost);
  const error = new Prisma.PrismaClientKnownRequestError('Database failure', {
    code,
    clientVersion: '5.22.0',
  });
  const logger = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  try {
    filter.catch(error, host);
    expect(adapter.reply.mock.calls[0].slice(1)).toEqual([
      {
        statusCode: expected,
        message:
          expected === 503
            ? 'The service is temporarily unavailable. Please try again.'
            : 'Internal server error',
        ...(expected === 503 ? { error: 'Service Unavailable' } : {}),
      },
      expected,
    ]);
  } finally {
    logger.mockRestore();
  }
});
