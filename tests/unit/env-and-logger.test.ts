import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/config/env.js';
import { createLogger } from '../../src/shared/logger.js';
import { AppError, NotFoundError, ValidationError } from '../../src/shared/errors.js';

describe('loadEnv', () => {
  it('parses valid environment configuration with defaults', () => {
    const env = loadEnv({
      DATABASE_URL: 'postgresql://workbuddy:dev@localhost:5432/workbuddy',
    });

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.TZ).toBe('UTC');
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.AI_TIMEOUT_MS).toBe(15000);
  });

  it('throws a clear error without leaking secret values when invalid', () => {
    expect(() =>
      loadEnv({
        DATABASE_URL: 'not-a-url',
        SLACK_BOT_TOKEN: 'xoxb-super-secret-token',
      }),
    ).toThrow(/Invalid environment configuration/);

    try {
      loadEnv({
        DATABASE_URL: 'not-a-url',
        SLACK_BOT_TOKEN: 'xoxb-super-secret-token',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      expect(msg).not.toContain('xoxb-super-secret-token');
      expect(msg).toContain('DATABASE_URL');
    }
  });
});

describe('createLogger', () => {
  it('redacts sensitive fields in log output', () => {
    const chunks: string[] = [];
    const origWrite = process.stdout.write.bind(process.stdout);
    process.stdout.write = ((chunk: string | Uint8Array) => {
      chunks.push(String(chunk));
      return true;
    }) as typeof process.stdout.write;

    try {
      const logger = createLogger('info', 'test-svc');
      logger.info('hello', {
        userId: 'u1',
        botToken: 'xoxb-secret',
        databaseUrl: 'postgresql://secret',
        nested: { apiKey: 'key-123', ok: true },
      });
    } finally {
      process.stdout.write = origWrite;
    }

    expect(chunks.length).toBe(1);
    const parsed = JSON.parse(chunks[0]!) as Record<string, unknown>;
    expect(parsed['service']).toBe('test-svc');
    expect(parsed['msg']).toBe('hello');
    const meta = parsed['meta'] as Record<string, unknown>;
    expect(meta['userId']).toBe('u1');
    expect(meta['botToken']).toBe('[REDACTED]');
    expect(meta['databaseUrl']).toBe('[REDACTED]');
    const nested = meta['nested'] as Record<string, unknown>;
    expect(nested['apiKey']).toBe('[REDACTED]');
    expect(nested['ok']).toBe(true);
  });
});

describe('errors', () => {
  it('creates typed operational errors', () => {
    const v = new ValidationError('bad input');
    expect(v).toBeInstanceOf(AppError);
    expect(v.statusCode).toBe(400);
    expect(v.code).toBe('VALIDATION_ERROR');

    const n = new NotFoundError('missing task');
    expect(n.statusCode).toBe(404);
    expect(n.code).toBe('NOT_FOUND');
  });
});
