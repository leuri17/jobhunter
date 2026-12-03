import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import type { InjectOptions, LightMyRequestResponse } from 'fastify';
import { buildServer } from '../src/server.js';

function outcome(res: LightMyRequestResponse): { status: number; body: unknown } {
  return { status: res.statusCode, body: res.json() };
}

describe('error handler for a request the body parser rejects (#379)', () => {
  const MALFORMED_JSON = {
    method: 'PATCH',
    url: '/api/config',
    headers: { 'content-type': 'application/json' },
    payload: '{"patch":',
  } satisfies InjectOptions;

  const NO_BODY = {
    method: 'PATCH',
    url: '/api/config',
    headers: { 'content-type': 'application/json' },
  } satisfies InjectOptions;

  let app: Awaited<ReturnType<typeof buildServer>>;
  let stderr: string[];
  let restoreStderr: () => void;

  beforeAll(async () => {
    app = await buildServer({ env: { port: 0, host: '127.0.0.1' } });
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    stderr = [];
    const write = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderr.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString());
      return true;
    });
    restoreStderr = () => void write.mockRestore();
  });

  afterEach(() => {
    restoreStderr();
  });

  it('answers 400 invalid_json_body for a JSON body that does not parse', async () => {
    const res = await app.inject(MALFORMED_JSON);

    expect(outcome(res)).toEqual({
      status: 400,
      body: {
        schemaVersion: 1,
        error: {
          code: 'invalid_json_body',
          message: 'Request body is not valid JSON.',
          details: null,
        },
      },
    });
  });

  it('answers 400 empty_json_body for a JSON content type with no body', async () => {
    const res = await app.inject(NO_BODY);

    expect(outcome(res)).toEqual({
      status: 400,
      body: {
        schemaVersion: 1,
        error: { code: 'empty_json_body', message: 'Request body is empty.', details: null },
      },
    });
  });

  it('answers 400 invalid_json_body on a second route as well, so the rule belongs to the error handler', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/jobs/reevaluate',
      headers: { 'content-type': 'application/json' },
      payload: '{',
    });

    expect(outcome(res)).toEqual({
      status: 400,
      body: {
        schemaVersion: 1,
        error: {
          code: 'invalid_json_body',
          message: 'Request body is not valid JSON.',
          details: null,
        },
      },
    });
  });

  it('answers 415 invalid_request for a content type Fastify has no parser for', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/config',
      headers: { 'content-type': 'application/xml' },
      payload: '<patch/>',
    });

    expect(outcome(res)).toEqual({
      status: 415,
      body: {
        schemaVersion: 1,
        error: {
          code: 'invalid_request',
          message: 'The request could not be read.',
          details: null,
        },
      },
    });
  });

  it.each<[string, InjectOptions, string]>([
    ['a JSON body that does not parse', MALFORMED_JSON, 'FST_ERR_CTP_INVALID_JSON_BODY'],
    ['no body', NO_BODY, 'FST_ERR_CTP_EMPTY_JSON_BODY'],
  ])('writes one stderr line and no stack trace for %s', async (_case, request, fastifyCode) => {
    await app.inject(request);

    expect(stderr.join('').trimEnd().split('\n')).toEqual([
      expect.stringContaining(`sidecar: client_error (${fastifyCode}): `),
    ]);
  });

  it('still answers 500 internal_error for a plain Error, with its message and stack on stderr', async () => {
    const failing = await buildServer({
      env: { port: 0, host: '127.0.0.1' },
      secretsBackend: async () => {
        throw new Error('secrets backend exploded');
      },
    });
    try {
      const res = await failing.inject({
        method: 'GET',
        url: '/api/secrets/api-key?provider=openrouter',
      });

      expect(outcome(res)).toEqual({
        status: 500,
        body: {
          schemaVersion: 1,
          error: { code: 'internal_error', message: 'Internal server error', details: null },
        },
      });
    } finally {
      await failing.close();
    }

    const written = stderr.join('');
    expect(written).toContain(
      'sidecar: internal_error (non-ApplicationError): Error: secrets backend exploded\n',
    );
    expect(written).toMatch(/\n {4}at /);
  });
});
