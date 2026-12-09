import 'reflect-metadata';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Module, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccountController } from '../auth/account.controller';
import { AuthController } from '../auth/auth.controller';
import { AdminSessionService } from '../admin/admin-session.service';
import { ClientsService } from '../clients/clients.service';
import { ENV } from '../config/env';
import { MembershipsService } from '../memberships/memberships.service';
import { OidcService } from '../oidc/oidc.service';
import { ProfileService } from '../profile/profile.service';
import { SessionService } from '../sessions/session.service';
import { UsersService } from '../users/users.service';
import { AppSecretGuard } from './app-secret.guard';
import { CsrfGuard } from './csrf.guard';
import { installSecurityHeaders } from './security-headers';

type Middleware = (req: IncomingMessage, res: ServerResponse & { locals: Record<string, unknown> }, next: (err?: unknown) => void) => void;

describe('installSecurityHeaders', () => {
  const middlewares: Middleware[] = [];
  installSecurityHeaders({ use: (mw: Middleware) => middlewares.push(mw) } as never);

  const server = createServer((req, res) => {
    const extRes = Object.assign(res, { locals: {} as Record<string, unknown> });
    let index = 0;
    const next = (err?: unknown) => {
      if (err) {
        extRes.statusCode = 500;
        extRes.end(String(err));
        return;
      }
      const mw = middlewares[index++];
      if (mw) {
        mw(req, extRes, next);
      } else {
        extRes.setHeader('content-type', 'application/json');
        extRes.end(JSON.stringify({ nonce: extRes.locals.cspNonce }));
      }
    };
    next();
  });
  let origin = '';

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  });

  it('sets Referrer-Policy to same-origin and attaches a per-request CSP nonce', async () => {
    const first = await fetch(`${origin}/ping`);
    expect(first.headers.get('referrer-policy')).toBe('same-origin');
    const firstBody = (await first.json()) as { nonce: string };
    expect(firstBody.nonce).toBeTruthy();
    expect(first.headers.get('content-security-policy')).toContain(`'nonce-${firstBody.nonce}'`);

    const second = await fetch(`${origin}/ping`);
    expect(second.headers.get('referrer-policy')).toBe('same-origin');
    const secondBody = (await second.json()) as { nonce: string };
    expect(secondBody.nonce).not.toBe(firstBody.nonce);
  });
});

describe('portal form submission with security headers and CsrfGuard', () => {
  const USER_ID = '00000000-0000-0000-0000-000000000093';
  const sessions = new Map<string, { userId: string; ua: string; ip: string; lastSeenAt: number }>();
  const userState = { name: '', profileCompleted: false };

  class StubSessions {
    async get(sid: string) { return sessions.get(sid) ?? null; }
    async touch() {}
    async listForUser(userId: string, currentSid?: string) {
      return [...sessions]
        .filter(([, s]) => s.userId === userId)
        .map(([id, s]) => ({ id, current: id === currentSid, createdAt: s.lastSeenAt, lastSeenAt: s.lastSeenAt, ua: s.ua, ip: s.ip }));
    }
    async revoke(sid: string) { sessions.delete(sid); }
    async revokeAll(userId: string) {
      for (const [id, s] of sessions) if (s.userId === userId) sessions.delete(id);
    }
  }

  class StubUsers {
    async findById(id: string) {
      if (id !== USER_ID) return null;
      return {
        id,
        email: 'user@example.test',
        name: userState.name || null,
        avatar_url: null,
        profile_completed_at: userState.profileCompleted ? '2026-12-09T00:00:00.000Z' : null,
      };
    }
    async updateProfile(id: string, name?: string) {
      if (name != null) {
        userState.name = name;
        userState.profileCompleted = true;
      }
      return this.findById(id);
    }
    async identities() { return [{ provider: 'google', linkedAt: '2026-12-09T00:00:00.000Z' }]; }
  }

  // Vitest(esbuild) 는 TypeScript emitDecoratorMetadata 를 생략하므로 Nest DI 용 파라미터 타입을 등록한다.
  Reflect.defineMetadata(
    'design:paramtypes',
    [ClientsService, OidcService, SessionService, UsersService, MembershipsService, AdminSessionService],
    AuthController,
  );
  Reflect.defineMetadata(
    'design:paramtypes',
    [ClientsService, OidcService, SessionService, UsersService, MembershipsService, ProfileService],
    AccountController,
  );

  @Module({
    controllers: [AuthController, AccountController],
    providers: [
      { provide: ClientsService, useValue: { find: async () => null } },
      { provide: OidcService, useValue: {} },
      { provide: SessionService, useClass: StubSessions },
      { provide: AdminSessionService, useValue: {} },
      { provide: UsersService, useClass: StubUsers },
      { provide: MembershipsService, useValue: { listForUser: async () => [] } },
      { provide: ProfileService, useValue: {} },
      { provide: AppSecretGuard, useValue: { canActivate: () => true } },
      CsrfGuard,
    ],
  })
  class TestPortalModule {}

  let app: INestApplication;
  let origin = '';
  const prevAuthOrigin = ENV.authOrigin;

  beforeAll(async () => {
    app = await NestFactory.create(TestPortalModule, { logger: false });
    installSecurityHeaders(app);
    app.use(cookieParser());
    await app.listen(0, '127.0.0.1');
    origin = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    ENV.authOrigin = origin;
  });

  afterAll(async () => {
    ENV.authOrigin = prevAuthOrigin;
    await app?.close();
  });

  function extractCookie(setCookies: string[], name: string): string {
    const match = setCookies
      .map((entry) => entry.split(';')[0])
      .find((pair) => pair.startsWith(`${name}=`));
    if (!match) throw new Error(`Missing cookie: ${name}`);
    return decodeURIComponent(match.slice(name.length + 1));
  }

  it('returns Referrer-Policy: same-origin on /client and accepts same-origin onboarding profile and logout form posts', async () => {
    sessions.set('sid-1', { userId: USER_ID, ua: 'Chrome', ip: '127.0.0.1', lastSeenAt: Date.now() });
    userState.name = '';
    userState.profileCompleted = false;

    const portalRes = await fetch(`${origin}/client`, {
      headers: { cookie: 'sid=sid-1' },
    });
    expect(portalRes.status).toBe(200);
    expect(portalRes.headers.get('referrer-policy')).toBe('same-origin');
    const csrf = extractCookie(portalRes.headers.getSetCookie(), 'csrf');

    // Origin: null (previously sent by Chrome under no-referrer) remains blocked by CsrfGuard
    const blockedRes = await fetch(`${origin}/account/profile?csrf=${encodeURIComponent(csrf)}`, {
      method: 'POST',
      headers: {
        origin: 'null',
        cookie: `sid=sid-1; csrf=${csrf}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ name: '차단될 이름' }).toString(),
      redirect: 'manual',
    });
    expect(blockedRes.status).toBe(403);
    expect(await blockedRes.json()).toMatchObject({ message: 'cross-origin request' });

    // Same-origin Origin header (sent by Chrome under Referrer-Policy: same-origin) succeeds
    const profileRes = await fetch(`${origin}/account/profile?csrf=${encodeURIComponent(csrf)}`, {
      method: 'POST',
      headers: {
        origin,
        cookie: `sid=sid-1; csrf=${csrf}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ name: '온보딩 사용자' }).toString(),
      redirect: 'manual',
    });
    expect(profileRes.status).toBe(302);
    expect(profileRes.headers.get('location')).toBe('/client?notice=profile_saved');
    expect(profileRes.headers.get('referrer-policy')).toBe('same-origin');
    expect(userState.name).toBe('온보딩 사용자');
    expect(userState.profileCompleted).toBe(true);

    // Same-origin logout form post succeeds without 403
    const logoutRes = await fetch(`${origin}/logout?csrf=${encodeURIComponent(csrf)}`, {
      method: 'POST',
      headers: {
        origin,
        cookie: `sid=sid-1; csrf=${csrf}`,
      },
      redirect: 'manual',
    });
    expect(logoutRes.status).toBe(302);
    expect(logoutRes.headers.get('location')).toBe(`${origin}/client`);
    expect(logoutRes.headers.get('referrer-policy')).toBe('same-origin');
    expect(sessions.has('sid-1')).toBe(false);

    // Same-origin logout/all form post succeeds without 403
    sessions.set('sid-2', { userId: USER_ID, ua: 'Chrome', ip: '127.0.0.1', lastSeenAt: Date.now() });
    const logoutAllRes = await fetch(`${origin}/logout/all?csrf=${encodeURIComponent(csrf)}`, {
      method: 'POST',
      headers: {
        origin,
        cookie: `sid=sid-2; csrf=${csrf}`,
      },
      redirect: 'manual',
    });
    expect(logoutAllRes.status).toBe(302);
    expect(logoutAllRes.headers.get('location')).toBe(`${origin}/client`);
    expect(logoutAllRes.headers.get('referrer-policy')).toBe('same-origin');
    expect(sessions.has('sid-2')).toBe(false);
  });
});
