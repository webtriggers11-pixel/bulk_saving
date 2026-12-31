import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import { DEFAULT_LISTEN_HOST, listenHostFrom, startListening } from '../bootstrap';
import { HealthModule } from '../health/health.module';
import { validateEnv } from './env.validation';

/** CHORE-030 / ADR-0059: nothing answers the network unless someone asked for it. */

const REPO_ROOT = join(__dirname, '..', '..', '..', '..');
const readRepoFile = (...path: string[]): string =>
  readFileSync(join(REPO_ROOT, ...path), 'utf8').replace(/\r\n/g, '\n');

describe('the address the API listens on', () => {
  it.each([undefined, 'development', 'test', 'production'])('is this machine only when NODE_ENV is %s', (NODE_ENV) => {
    expect(listenHostFrom({ NODE_ENV })).toBe('127.0.0.1');
  });

  it('treats a blank LISTEN_HOST as unset', () => {
    expect(listenHostFrom({ LISTEN_HOST: '' })).toBe(DEFAULT_LISTEN_HOST);
    expect(listenHostFrom({ LISTEN_HOST: '  ' })).toBe(DEFAULT_LISTEN_HOST);
  });

  it('follows LISTEN_HOST when it is set, and ignores a HOST some shells export', () => {
    expect(listenHostFrom({ LISTEN_HOST: '0.0.0.0' })).toBe('0.0.0.0');
    expect(listenHostFrom({ HOST: '0.0.0.0' })).toBe(DEFAULT_LISTEN_HOST);
  });

  it.each([
    ['unset', undefined, '127.0.0.1'],
    ['0.0.0.0', '0.0.0.0', '0.0.0.0'],
  ])('really binds the socket there (LISTEN_HOST %s)', async (_label, LISTEN_HOST, expected) => {
    const moduleRef = await Test.createTestingModule({ imports: [HealthModule] }).compile();
    const app = moduleRef.createNestApplication();
    try {
      await startListening(app, { PORT: '0', LISTEN_HOST });
      expect(((app.getHttpServer() as Server).address() as AddressInfo).address).toBe(expected);
    } finally {
      await app.close();
    }
  });

  it('is what main.ts uses', () => {
    const main = readRepoFile('apps', 'backend', 'src', 'main.ts');
    expect(main).toContain('await startListening(app);');
    expect(main).not.toContain('.listen(');
  });
});

describe('LISTEN_HOST validation', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    REDIS_HOST: 'localhost',
    REDIS_PORT: '6379',
    JWT_ACCESS_SECRET: 'a-real-access-secret-value',
    JWT_REFRESH_SECRET: 'a-real-refresh-secret-value',
    OTP_HASH_SECRET: 'a-real-otp-hash-secret-value',
  };

  it('accepts unset, blank and IP addresses', () => {
    for (const LISTEN_HOST of [undefined, '', '127.0.0.1', '0.0.0.0', ' 0.0.0.0 ', '::']) {
      expect(() => validateEnv({ ...base, LISTEN_HOST })).not.toThrow();
    }
  });

  it('refuses anything else at boot', () => {
    for (const LISTEN_HOST of ['true', 'my-laptop', '0.0.0.0:3000']) {
      expect(() => validateEnv({ ...base, LISTEN_HOST })).toThrow(/LISTEN_HOST must be an IP address/);
    }
  });
});

describe('the containers', () => {
  it('dev Postgres and Redis publish their ports on this machine only', () => {
    const compose = readRepoFile('docker-compose.yml').replace(/#.*$/gm, '');
    // Every host:container pair, however the YAML is written; a new `ports:` must be added here on purpose.
    expect(compose.match(/(?:[\w.[\]:]+:)?\d+:\d+/g)).toEqual(['127.0.0.1:5442:5432', '127.0.0.1:6399:6379']);
    expect(compose.match(/\bports\b/g)).toHaveLength(2);
    expect(compose).not.toMatch(/\bnetwork_mode\b/);
  });

  it('the production image listens on every address, or its published port would be dead', () => {
    const runtime = readRepoFile('apps', 'backend', 'Dockerfile').split(/^FROM base AS runtime$/m)[1];
    expect(runtime).toMatch(/^ENV LISTEN_HOST=0\.0\.0\.0$/m);
  });
});
