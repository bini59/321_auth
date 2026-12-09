import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { Module, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AuthController } from './auth.controller';
import { AccountController } from './account.controller';
import { ClientsService } from '../clients/clients.service';
import { OidcService } from '../oidc/oidc.service';
import { validateReturnTo } from '../oidc/return-to';
import { SessionService } from '../sessions/session.service';
import { UsersService } from '../users/users.service';
import { MembershipsService } from '../memberships/memberships.service';
import { AdminSessionService } from '../admin/admin-session.service';
import { ProfileService } from '../profile/profile.service';
import { AppSecretGuard } from '../security/app-secret.guard';
import { CsrfGuard } from '../security/csrf.guard';
import { installSecurityHeaders } from '../security/security-headers';
import { ENV } from '../config/env';

const USER_ID = '00000000-0000-0000-0000-000000000096';

const CLIENTS = {
  n2c: {
    client_id: 'n2c',
    name: 'Notion iCal',
    logo_url: null,
    theme_color: null,
    allowed_origins: ['https://n2c.bini59.dev'],
    default_redirect: 'https://n2c.bini59.dev/',
    auto_provision: true,
    onboarding_path: null,
    secret_hash: '',
    is_active: true,
  },
  inactive: {
    client_id: 'inactive',
    name: 'Inactive',
    logo_url: null,
    theme_color: null,
    allowed_origins: ['https://inactive.bini59.dev'],
    default_redirect: 'https://inactive.bini59.dev/',
    auto_provision: true,
    onboarding_path: null,
    secret_hash: '',
    is_active: false,
  },
};

function extractCookie(setCookies: string[], name: string): string {
  const match = setCookies
    .map((entry) => entry.split(';')[0])
    .find((pair) => pair.startsWith(`${name}=`));
  if (!match) throw new Error(`Missing cookie: ${name}`);
  return decodeURIComponent(match.slice(name.length + 1));
}

describe('onboarding return_to flow', () => {
  const sessions = new Map<string, { userId: string; ua: string; ip: string; lastSeenAt: number }>();
  const states = new Map<string, { provider: string; clientId: string | null; returnTo: string; verifier: string; nonce: string }>();
  const userState = { name: '', profileCompleted: false };

  class StubClients {
    async find(id: string) {
      return CLIENTS[id as keyof typeof CLIENTS] ?? null;
    }
  }

  class StubOidc {
    validateReturnTo(returnTo: string | undefined, client: { allowed_origins: string[]; default_redirect: string }) {
      return validateReturnTo(returnTo, client);
    }
    async buildAuthUrl(provider: string, clientId: string | null, returnTo: string) {
      const state = `state-${states.size + 1}`;
      states.set(state, { provider, clientId, returnTo, verifier: 'v', nonce: 'n' });
      return `https://provider.example/auth?state=${state}`;
    }
    async consumeState(state: string) {
      const entry = states.get(state) ?? null;
      states.delete(state);
      return entry;
    }
    async exchangeCode() {
      return { id_token: 'mock-id-token' };
    }
    async verifyIdToken() {
      return { sub: 'sub-96', nonce: 'n' };
    }
    normalize(provider: 'google' | 'kakao') {
      return {
        provider,
        providerUserId: 'sub-96',
        email: 'new@example.test',
        emailVerified: true,
        name: null,
        avatarUrl: null,
      };
    }
  }

  class StubSessions {
    async create(userId: string, meta: { ua?: string; ip?: string } = {}) {
      const sid = `sid-${sessions.size + 1}`;
      sessions.set(sid, { userId, ua: meta.ua ?? '', ip: meta.ip ?? '', lastSeenAt: Date.now() });
      return sid;
    }
    async get(sid: string) {
      return sessions.get(sid) ?? null;
    }
    async listForUser() {
      return [];
    }
  }

  class StubUsers {
    async findById(id: string) {
      if (id !== USER_ID) return null;
      return {
        id,
        email: 'new@example.test',
        email_verified: true,
        name: userState.name,
        avatar_url: null,
        profile_completed_at: userState.profileCompleted ? '2026-12-09T00:00:00.000Z' : null,
      };
    }
    async upsertFromProvider() {
      return USER_ID;
    }
    async updateProfile(id: string, name?: string) {
      if (name != null) {
        userState.name = name;
        userState.profileCompleted = true;
      }
      return this.findById(id);
    }
    async identities() {
      return [{ provider: 'google', linkedAt: '2026-12-09T00:00:00.000Z' }];
    }
  }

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
      { provide: ClientsService, useClass: StubClients },
      { provide: OidcService, useClass: StubOidc },
      { provide: SessionService, useClass: StubSessions },
      { provide: UsersService, useClass: StubUsers },
      { provide: MembershipsService, useValue: { ensure: async () => {}, listForUser: async () => [] } },
      { provide: AdminSessionService, useValue: {} },
      { provide: ProfileService, useValue: {} },
      { provide: AppSecretGuard, useValue: { canActivate: () => true } },
      CsrfGuard,
    ],
  })
  class TestOnboardingModule {}

  let app: INestApplication;
  let origin = '';
  const prevAuthOrigin = ENV.authOrigin;

  beforeAll(async () => {
    app = await NestFactory.create(TestOnboardingModule, { logger: false });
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

  async function completeOAuthAsNewUser(clientId: string, returnTo: string) {
    userState.name = '';
    userState.profileCompleted = false;

    const startRes = await fetch(
      `${origin}/login/google?client_id=${encodeURIComponent(clientId)}&return_to=${encodeURIComponent(returnTo)}`,
      { redirect: 'manual' },
    );
    expect(startRes.status).toBe(302);
    const state = new URL(startRes.headers.get('location')!).searchParams.get('state')!;
    const oauthStateCookie = extractCookie(startRes.headers.getSetCookie(), 'oauth_state');

    const cbRes = await fetch(
      `${origin}/callback/google?state=${encodeURIComponent(state)}&code=mock-code`,
      { headers: { cookie: `oauth_state=${oauthStateCookie}` }, redirect: 'manual' },
    );
    expect(cbRes.status).toBe(302);
    const sid = extractCookie(cbRes.headers.getSetCookie(), 'sid');
    return { sid, location: cbRes.headers.get('location')! };
  }

  it('redirects a new user from OAuth callback to onboarding with client_id and return_to, then back to return_to after saving name', async () => {
    const targetReturnTo = 'https://n2c.bini59.dev/calendars?tab=sync';
    const { sid, location } = await completeOAuthAsNewUser('n2c', targetReturnTo);

    const onboardingUrl = new URL(location);
    expect(onboardingUrl.pathname).toBe('/client');
    expect(onboardingUrl.searchParams.get('onboarding')).toBe('1');
    expect(onboardingUrl.searchParams.get('client_id')).toBe('n2c');
    expect(onboardingUrl.searchParams.get('return_to')).toBe(targetReturnTo);

    const pageRes = await fetch(location, { headers: { cookie: `sid=${sid}` } });
    expect(pageRes.status).toBe(200);
    expect(pageRes.headers.get('content-security-policy')).toContain("form-action 'self' https://n2c.bini59.dev");
    const csrf = extractCookie(pageRes.headers.getSetCookie(), 'csrf');
    const html = await pageRes.text();
    expect(html).toContain('<input type="hidden" name="client_id" value="n2c">');
    expect(html).toContain(`<input type="hidden" name="return_to" value="${targetReturnTo}">`);

    const submitRes = await fetch(`${origin}/account/profile?csrf=${encodeURIComponent(csrf)}`, {
      method: 'POST',
      headers: {
        origin,
        cookie: `sid=${sid}; csrf=${csrf}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ name: '홍길동', client_id: 'n2c', return_to: targetReturnTo }).toString(),
      redirect: 'manual',
    });
    expect(submitRes.status).toBe(302);
    expect(submitRes.headers.get('location')).toBe(targetReturnTo);
    expect(userState.profileCompleted).toBe(true);
    expect(userState.name).toBe('홍길동');
  });

  it('preserves client_id and return_to across name_invalid failure so retrying returns to the app', async () => {
    const targetReturnTo = 'https://n2c.bini59.dev/setup';
    const { sid, location } = await completeOAuthAsNewUser('n2c', targetReturnTo);

    const pageRes = await fetch(location, { headers: { cookie: `sid=${sid}` } });
    const csrf = extractCookie(pageRes.headers.getSetCookie(), 'csrf');

    const invalidRes = await fetch(`${origin}/account/profile?csrf=${encodeURIComponent(csrf)}`, {
      method: 'POST',
      headers: {
        origin,
        cookie: `sid=${sid}; csrf=${csrf}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ name: 'a', client_id: 'n2c', return_to: targetReturnTo }).toString(),
      redirect: 'manual',
    });
    expect(invalidRes.status).toBe(302);
    const retryUrl = new URL(invalidRes.headers.get('location')!, origin);
    expect(retryUrl.pathname).toBe('/client');
    expect(retryUrl.searchParams.get('notice')).toBe('name_invalid');
    expect(retryUrl.searchParams.get('client_id')).toBe('n2c');
    expect(retryUrl.searchParams.get('return_to')).toBe(targetReturnTo);

    const retryPageRes = await fetch(retryUrl.toString(), { headers: { cookie: `sid=${sid}` } });
    const retryCsrf = extractCookie(retryPageRes.headers.getSetCookie(), 'csrf');
    const retryHtml = await retryPageRes.text();
    expect(retryHtml).toContain('이름은 2–40자로 입력해주세요.');
    expect(retryHtml).toContain('<input type="hidden" name="client_id" value="n2c">');
    expect(retryHtml).toContain(`<input type="hidden" name="return_to" value="${targetReturnTo}">`);

    const okRes = await fetch(`${origin}/account/profile?csrf=${encodeURIComponent(retryCsrf)}`, {
      method: 'POST',
      headers: {
        origin,
        cookie: `sid=${sid}; csrf=${retryCsrf}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ name: '재시도유저', client_id: 'n2c', return_to: targetReturnTo }).toString(),
      redirect: 'manual',
    });
    expect(okRes.status).toBe(302);
    expect(okRes.headers.get('location')).toBe(targetReturnTo);
  });

  it('blocks tampered external return_to and falls back to /client?notice=profile_saved', async () => {
    const { sid } = await completeOAuthAsNewUser('n2c', 'https://n2c.bini59.dev/');

    const tamperedPageRes = await fetch(
      `${origin}/client?onboarding=1&client_id=n2c&return_to=${encodeURIComponent('https://evil.example/phish')}`,
      { headers: { cookie: `sid=${sid}` } },
    );
    expect(tamperedPageRes.headers.get('content-security-policy')).toMatch(/form-action 'self'(?:;|$)/);
    expect(tamperedPageRes.headers.get('content-security-policy')).not.toContain('evil.example');
    const csrf = extractCookie(tamperedPageRes.headers.getSetCookie(), 'csrf');
    const tamperedHtml = await tamperedPageRes.text();
    expect(tamperedHtml).not.toContain('evil.example');
    expect(tamperedHtml).not.toContain('name="return_to"');

    for (const payload of [
      { name: '유저1', client_id: 'n2c', return_to: 'https://evil.example/phish' },
      { name: '유저2', client_id: 'n2c', return_to: 'javascript:alert(1)' },
      { name: '유저3', client_id: 'unknown', return_to: 'https://n2c.bini59.dev/' },
      { name: '유저4', client_id: 'inactive', return_to: 'https://inactive.bini59.dev/' },
    ]) {
      const res = await fetch(`${origin}/account/profile?csrf=${encodeURIComponent(csrf)}`, {
        method: 'POST',
        headers: {
          origin,
          cookie: `sid=${sid}; csrf=${csrf}`,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams(payload).toString(),
        redirect: 'manual',
      });
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('/client?notice=profile_saved');
    }
  });

  it('redirects direct /client profile edits to /client?notice=profile_saved', async () => {
    userState.name = '기존유저';
    userState.profileCompleted = true;
    const sid = 'sid-direct';
    sessions.set(sid, { userId: USER_ID, ua: 'Chrome', ip: '127.0.0.1', lastSeenAt: Date.now() });

    const pageRes = await fetch(`${origin}/client`, { headers: { cookie: `sid=${sid}` } });
    expect(pageRes.status).toBe(200);
    const csrf = extractCookie(pageRes.headers.getSetCookie(), 'csrf');
    const html = await pageRes.text();
    expect(html).not.toContain('name="return_to"');

    const submitRes = await fetch(`${origin}/account/profile?csrf=${encodeURIComponent(csrf)}`, {
      method: 'POST',
      headers: {
        origin,
        cookie: `sid=${sid}; csrf=${csrf}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ name: '수정된이름' }).toString(),
      redirect: 'manual',
    });
    expect(submitRes.status).toBe(302);
    expect(submitRes.headers.get('location')).toBe('/client?notice=profile_saved');
    expect(userState.name).toBe('수정된이름');
  });
});
