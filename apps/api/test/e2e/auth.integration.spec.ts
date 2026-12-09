import { createServer, type Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { test, expect, type Page } from '@playwright/test';
// Playwright's esbuild path cannot transpile Nest legacy decorators. The API build
// is loaded here so the E2E test exercises the same emitted controller metadata.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { AuthController } = require('../../dist/auth/auth.controller.js');
const { AccountController } = require('../../dist/auth/account.controller.js');
const { AdminSessionService } = require('../../dist/admin/admin-session.service.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { AppSecretGuard } = require('../../dist/security/app-secret.guard.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { CsrfGuard } = require('../../dist/security/csrf.guard.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ClientsService } = require('../../dist/clients/clients.service.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { OidcService } = require('../../dist/oidc/oidc.service.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { validateReturnTo } = require('../../dist/oidc/return-to.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { SessionService } = require('../../dist/sessions/session.service.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { UsersService } = require('../../dist/users/users.service.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { MembershipsService } = require('../../dist/memberships/memberships.service.js');
const { ProfileService } = require('../../dist/profile/profile.service.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ENV } = require('../../dist/config/env.js');

const USER_ID = '00000000-0000-0000-0000-000000000033';
const APP_SECRET = 'e2e-alpha-secret';
const CLIENTS = {
  alpha: { client_id: 'alpha', name: 'Alpha', logo_url: null, theme_color: null, allowed_origins: [] as string[], default_redirect: '', auto_provision: true, onboarding_path: null, secret_hash: '', is_active: true },
  beta: { client_id: 'beta', name: 'Beta', logo_url: null, theme_color: null, allowed_origins: [] as string[], default_redirect: '', auto_provision: false, onboarding_path: '/onboarding', secret_hash: '', is_active: true },
  inactive: { client_id: 'inactive', name: 'Inactive', logo_url: null, theme_color: null, allowed_origins: [] as string[], default_redirect: '', auto_provision: true, onboarding_path: null, secret_hash: '', is_active: false },
};

class FakeClients {
  async find(id: string) { return CLIENTS[id as keyof typeof CLIENTS] ?? null; }
  async verifySecret(id: string, secret: string) { return (id === 'alpha' || id === 'beta' || id === 'inactive') && secret === APP_SECRET ? CLIENTS[id as 'alpha' | 'beta' | 'inactive'] : null; }
}

class FakeSessions {
  private readonly sessions = new Map<string, { userId: string; ua: string; ip: string; lastSeenAt: number }>();
  async create(userId: string, meta: { ua?: string; ip?: string } = {}) {
    const sid = `sid-${this.sessions.size + 1}`;
    this.sessions.set(sid, { userId, ua: meta.ua ?? '', ip: meta.ip ?? '', lastSeenAt: Date.now() });
    return sid;
  }
  async get(sid: string) { return this.sessions.get(sid) ?? null; }
  async touch() {}
  async listForUser(userId: string, currentSid?: string) {
    return [...this.sessions]
      .filter(([, session]) => session.userId === userId)
      .map(([sid, session]) => ({ id: sid, current: sid === currentSid, createdAt: session.lastSeenAt, lastSeenAt: session.lastSeenAt, ua: session.ua, ip: session.ip }))
      .sort((a, b) => (a.current ? -1 : b.current ? 1 : b.lastSeenAt - a.lastSeenAt));
  }
  async revoke(sid: string) { this.sessions.delete(sid); }
  async revokeAll(userId: string) { for (const [sid, session] of this.sessions) if (session.userId === userId) this.sessions.delete(sid); }
}

class FakeUsers {
  deleted = false;
  name = 'E2E User';
  profileCompleted = true;
  avatarUrl: string | null = null;
  linkedUserId: string | undefined;
  async findById(id: string) { return id === USER_ID && !this.deleted ? { id, email: 'e2e@example.test', name: this.name, avatar_url: this.avatarUrl, profile_completed_at: this.profileCompleted ? '2026-08-07T00:00:00.000Z' : null } : null; }
  async upsertFromProvider() { return USER_ID; }
  async linkIdentity(userId: string) { this.linkedUserId = userId; }
  async requestDeletion() { this.deleted = true; }
  async updateProfile(userId: string, name?: string, avatarUrl?: string) { if (name != null) this.name = name; if (avatarUrl != null) this.avatarUrl = avatarUrl; this.profileCompleted = true; return this.findById(userId); }
  async identities() { return [{ provider: 'google', linkedAt: '2026-08-07T00:00:00.000Z' }]; }
}

class FakeProfile { async saveAvatar() { return 'https://static.example/profile.png'; } async deleteAvatar() {} }

class FakeMemberships {
  private readonly memberships = new Map<string, { role: string; status: string; joinedAt: string }>();
  async find(userId: string, clientId: string) { return this.memberships.get(`${userId}:${clientId}`) ?? null; }
  async ensure(userId: string, clientId: string) { this.memberships.set(`${userId}:${clientId}`, { role: 'member', status: 'active', joinedAt: '2026-08-07T00:00:00.000Z' }); }
  async touch() {}
  async listForUser(userId: string) {
    return [...this.memberships]
      .filter(([key]) => key.startsWith(`${userId}:`))
      .map(([key, membership]) => {
        const clientId = key.slice(userId.length + 1);
        const client = CLIENTS[clientId as keyof typeof CLIENTS];
        return { clientId, clientName: client?.name ?? clientId, themeColor: client?.theme_color ?? null, role: membership.role, status: membership.status, lastSeenAt: null };
      })
      .filter((membership) => CLIENTS[membership.clientId as keyof typeof CLIENTS]?.is_active !== false);
  }
  suspend(clientId: string) { this.memberships.set(`${USER_ID}:${clientId}`, { role: 'member', status: 'suspended', joinedAt: '2026-08-07T00:00:00.000Z' }); }
}

class FakeOidc {
  private readonly states = new Map<string, { provider: string; clientId: string | null; returnTo: string; mode?: string; existingUserId?: string; existingSessionId?: string; expiresAt: number }>();
  constructor(private readonly providerOrigin: string) {}
  validateReturnTo(returnTo: string | undefined, client: { allowed_origins: string[]; default_redirect: string }) { return validateReturnTo(returnTo, client); }
  async buildAuthUrl(provider: string, clientId: string | null, returnTo: string, opts: { mode?: string; existingUserId?: string; existingSessionId?: string } = {}) {
    const state = `${provider}-${this.states.size + 1}`;
    this.states.set(state, { provider, clientId, returnTo, ...opts, expiresAt: Date.now() + 600_000 });
    return `${this.providerOrigin}/authorize?provider=${provider}&state=${state}`;
  }
  async buildAccountAuthUrl(provider: string, mode: string, existingUserId?: string, existingSessionId?: string) {
    return this.buildAuthUrl(provider, null, `${ENV.authOrigin}/client`, { mode, existingUserId, existingSessionId });
  }
  async consumeState(state: string) { const value = this.states.get(state); this.states.delete(state); return value && value.expiresAt > Date.now() ? value : null; }
  expire(state: string) { const value = this.states.get(state); if (value) value.expiresAt = 0; }
  async exchangeCode() { return { id_token: 'mock-id-token' }; }
  async verifyIdToken() { return { sub: 'mock-provider-user', nonce: 'mock' }; }
  normalize(provider: 'google' | 'kakao') { return { provider, providerUserId: 'mock-provider-user', email: 'e2e@example.test', emailVerified: true, name: 'E2E User', avatarUrl: null }; }
}

class MockProvider {
  origin = '';
  server: Server | undefined;
  async start() {
    this.server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (url.pathname !== '/authorize') return res.writeHead(404).end();
      const callback = `http://127.0.0.1:${process.env.E2E_AUTH_PORT}/callback/${url.searchParams.get('provider')}?code=mock-code&state=${url.searchParams.get('state')}`;
      res.writeHead(302, { location: callback }).end();
    });
    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));
    const port = (this.server.address() as AddressInfo).port;
    this.origin = `http://127.0.0.1:${port}`;
  }
  async stop() { await new Promise<void>((resolve, reject) => this.server?.close((error) => error ? reject(error) : resolve())); }
}

@Module({
  controllers: [AuthController, AccountController],
  providers: [
    { provide: ClientsService, useClass: FakeClients },
    { provide: OidcService, useFactory: (server: MockProvider) => new FakeOidc(server.origin), inject: [MockProvider] },
    { provide: SessionService, useClass: FakeSessions },
    { provide: AdminSessionService, useValue: { create: () => { throw new Error('Unexpected admin session in user login'); } } },
    { provide: UsersService, useClass: FakeUsers },
    { provide: MembershipsService, useClass: FakeMemberships },
    { provide: ProfileService, useClass: FakeProfile },
    { provide: AppSecretGuard, useFactory: (clients: FakeClients) => new AppSecretGuard(clients as never), inject: [ClientsService] },
    CsrfGuard,
    { provide: MockProvider, useFactory: () => provider },
  ],
})
class E2eModule {}

let app: Awaited<ReturnType<typeof NestFactory.create>>;
let origin = '';
let provider: MockProvider;

test.beforeAll(async () => {
  provider = new MockProvider();
  await provider.start();
  app = await NestFactory.create(E2eModule, { logger: false });
  app.use(cookieParser());
  await app.listen(0, '127.0.0.1');
  const port = (app.getHttpServer().address() as AddressInfo).port;
  process.env.E2E_AUTH_PORT = String(port);
  origin = `http://127.0.0.1:${port}`;
  ENV.authOrigin = origin;
  CLIENTS.alpha.allowed_origins = [origin];
  CLIENTS.alpha.default_redirect = `${origin}/logged-in`;
  CLIENTS.beta.allowed_origins = [origin];
  CLIENTS.beta.default_redirect = `${origin}/onboarding`;
});

test.afterAll(async () => { await app.close(); await provider.stop(); });

async function login(page: Page, providerName: 'google' | 'kakao', clientId = 'alpha') {
  await page.goto(`${origin}/login?client_id=${clientId}&return_to=${encodeURIComponent(CLIENTS[clientId as 'alpha' | 'beta'].default_redirect)}`);
  await page.locator(`a[href*="/login/${providerName}"]`).click();
  await expect(page).toHaveURL(/logged-in|onboarding/);
}

test('Google browser round trip creates a session and verifies the active membership', async ({ page }) => {
  await login(page, 'google');
  await expect((await page.request.get(`${origin}/me?client_id=alpha`)).status()).toBe(200);
  const verify = await page.request.get(`${origin}/verify?client_id=alpha`, { headers: { 'x-app-secret': APP_SECRET } });
  expect(await verify.json()).toMatchObject({ userId: USER_ID, membership: { status: 'active' } });
});

test('Kakao browser round trip and cross-client SSO preserve one user session', async ({ page }) => {
  await login(page, 'kakao');
  await page.goto(`${origin}/login?client_id=beta&return_to=${encodeURIComponent(CLIENTS.beta.default_redirect)}`);
  await expect(page).toHaveURL(/onboarding/);
  const me = await page.request.get(`${origin}/me?client_id=beta`);
  expect(await me.json()).toMatchObject({ userId: USER_ID, membership: null });
});

test('auto_provision=false preserves an existing active membership', async ({ page }) => {
  await login(page, 'google');
  const memberships = app.get(MembershipsService) as unknown as FakeMemberships;
  await memberships.ensure(USER_ID, 'beta');
  const verify = await page.request.get(`${origin}/verify?client_id=beta`, { headers: { 'x-app-secret': APP_SECRET } });
  expect(await verify.json()).toMatchObject({ userId: USER_ID, membership: { status: 'active' } });
});

test('OAuth callback requires the initiating browser state cookie', async ({ page }) => {
  const response = await page.request.get(`${origin}/login/google?client_id=alpha&return_to=${encodeURIComponent(CLIENTS.alpha.default_redirect)}`, { maxRedirects: 0 });
  const state = new URL(response.headers().location!, origin).searchParams.get('state');
  await page.context().clearCookies();
  expect((await page.request.get(`${origin}/callback/google?state=${state}&code=x`)).status()).toBe(400);
});

test('state is single-use and rejects provider mismatch', async ({ page }) => {
  const response = await page.request.get(`${origin}/login/google?client_id=alpha&return_to=${encodeURIComponent(CLIENTS.alpha.default_redirect)}`, { maxRedirects: 0 });
  const location = response.headers().location;
  expect(location).toContain('state=google-');
  const state = new URL(location!, origin).searchParams.get('state');
  expect((await page.request.get(`${origin}/callback/kakao?state=${state}&code=x`)).status()).toBe(400);
  expect((await page.request.get(`${origin}/callback/google?state=${state}&code=x`)).status()).toBe(400);

  const expiredResponse = await page.request.get(`${origin}/login/kakao?client_id=alpha&return_to=${encodeURIComponent(CLIENTS.alpha.default_redirect)}`, { maxRedirects: 0 });
  const expiredState = new URL(expiredResponse.headers().location!, origin).searchParams.get('state')!;
  (app.get(OidcService) as unknown as FakeOidc).expire(expiredState);
  expect((await page.request.get(`${origin}/callback/kakao?state=${expiredState}&code=x`)).status()).toBe(400);
});

test('unknown and inactive services are rejected before any user or membership work', async ({ page }) => {
  expect((await page.request.get(`${origin}/login?client_id=missing`, { maxRedirects: 0 })).status()).toBe(400);
  expect((await page.request.get(`${origin}/login/google?client_id=inactive`, { maxRedirects: 0 })).status()).toBe(400);
  expect((await page.request.get(`${origin}/verify?client_id=missing`, { headers: { 'x-app-secret': APP_SECRET } })).status()).toBe(401);
  expect((await page.request.get(`${origin}/verify?client_id=inactive`, { headers: { 'x-app-secret': APP_SECRET } })).status()).toBe(401);
  expect((await page.request.post(`${origin}/memberships?client_id=inactive`, { headers: { 'x-app-secret': APP_SECRET, 'content-type': 'application/json' }, data: { serviceId: 'inactive', userId: USER_ID } })).status()).toBe(401);
  await login(page, 'google');
  expect((await page.request.get(`${origin}/me?client_id=inactive`)).status()).toBe(400);
});

test('a service cannot create a membership for another service', async ({ page }) => {
  const response = await page.request.post(`${origin}/memberships?client_id=alpha`, {
    headers: { 'x-app-secret': APP_SECRET, 'content-type': 'application/json' },
    data: { serviceId: 'beta', userId: USER_ID },
  });
  expect(response.status()).toBe(403);
});

test('the portal name form saves via POST and returns to the portal', async ({ page }) => {
  await login(page, 'google');
  await page.goto(`${origin}/client`);
  await page.locator('input[name="name"]').fill('새 이름');
  await page.locator('form[action^="/account/profile"] button[type="submit"]').click();
  await expect(page).toHaveURL(`${origin}/client?notice=profile_saved`);
  await expect(page.locator('input[name="name"]')).toHaveValue('새 이름');
  await expect(page.getByRole('alert')).toHaveText('변경사항이 저장되었습니다.');
});

test('the portal renders the linked apps and active sessions cards for the signed-in user', async ({ page }) => {
  await login(page, 'google');
  await page.request.get(`${origin}/me?client_id=alpha`);
  await page.goto(`${origin}/client`);

  await expect(page.getByText('연동된 앱')).toBeVisible();
  await expect(page.getByText('Alpha', { exact: true })).toBeVisible();
  await expect(page.getByText('alpha', { exact: true })).toBeVisible();
  await expect(page.getByText('활성 세션')).toBeVisible();
  await expect(page.getByText('현재 세션')).toBeVisible();

  // 같은 앱 인스턴스를 공유하는 스위트라 앞선 테스트가 만든 membership 이 남아 있을 수 있다.
  const memberships = await (await page.request.get(`${origin}/account/memberships`)).json();
  expect(memberships.memberships).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ clientId: 'alpha', clientName: 'Alpha', role: 'member', status: 'active' }),
    ]),
  );
  expect(memberships.memberships.some((m: { clientId: string }) => m.clientId === 'inactive')).toBe(false);

  const sessions = await (await page.request.get(`${origin}/account/sessions`)).json();
  expect(sessions.sessions.length).toBeGreaterThan(0);
  // 현재 세션은 정확히 하나여야 하고, 목록 맨 앞에 온다.
  expect(sessions.sessions.filter((s: { current: boolean }) => s.current)).toHaveLength(1);
  expect(sessions.sessions[0]).toMatchObject({ current: true });
});

test('the new account list endpoints require a session', async ({ page }) => {
  expect((await page.request.get(`${origin}/account`)).status()).toBe(401);
  expect((await page.request.get(`${origin}/account/memberships`)).status()).toBe(401);
  expect((await page.request.get(`${origin}/account/sessions`)).status()).toBe(401);
  expect((await page.request.get(`${origin}/account/link/google`)).status()).toBe(401);
});

test('account login and identity linking share the callback without replacing the linked session', async ({ page }) => {
  await page.goto(`${origin}/client/login/google`);
  await expect(page).toHaveURL(`${origin}/client`);
  const sid = (await page.context().cookies(origin)).find((cookie) => cookie.name === 'sid')!.value;
  expect(await (await page.request.get(`${origin}/account`)).json()).toMatchObject({ userId: USER_ID, profileCompleted: true });

  await page.goto(`${origin}/account/link/kakao`);
  await expect(page).toHaveURL(`${origin}/client`);
  expect((app.get(UsersService) as FakeUsers).linkedUserId).toBe(USER_ID);
  expect((await page.context().cookies(origin)).find((cookie) => cookie.name === 'sid')!.value).toBe(sid);
  expect((await page.context().cookies(origin)).some((cookie) => cookie.name === 'admin_sid')).toBe(false);
});

test('account linking rejects a callback after the initiating session is replaced', async ({ page }) => {
  await login(page, 'google');
  const start = await page.request.get(`${origin}/account/link/kakao`, { maxRedirects: 0 });
  const state = new URL(start.headers().location!).searchParams.get('state');
  await page.context().addCookies([{ name: 'sid', value: 'different-session', url: origin }]);
  expect((await page.request.get(`${origin}/callback/kakao?state=${state}&code=x`)).status()).toBe(401);
});

test('account profile and avatar routes preserve CSRF, validation, and response status', async ({ page }) => {
  await login(page, 'google');
  await page.goto(`${origin}/client`);
  const csrf = (await page.context().cookies(origin)).find((cookie) => cookie.name === 'csrf')!.value;
  const headers = { 'x-csrf-token': csrf };
  expect((await page.request.patch(`${origin}/account/profile`, { data: { name: 'Updated Name' } })).status()).toBe(403);
  for (const path of ['profile', 'avatar', 'delete']) {
    expect((await page.request.post(`${origin}/account/${path}`)).status()).toBe(403);
  }
  expect((await page.request.patch(`${origin}/account/profile`, { headers, data: { name: 'a' } })).status()).toBe(400);
  const profile = await page.request.patch(`${origin}/account/profile`, { headers, data: { name: 'Updated Name' } });
  expect(profile.status()).toBe(200);
  expect(await profile.json()).toMatchObject({ id: USER_ID, name: 'Updated Name', identities: [{ provider: 'google' }] });
  expect((await page.request.post(`${origin}/account/avatar`, { headers })).status()).toBe(400);
  const avatar = await page.request.post(`${origin}/account/avatar`, {
    headers,
    multipart: { file: { name: 'avatar.png', mimeType: 'image/png', buffer: Buffer.from('image handled by FakeProfile') } },
  });
  expect(avatar.status()).toBe(200);
  expect(await avatar.json()).toEqual({ avatarUrl: 'https://static.example/profile.png' });
  expect((await page.request.post(`${origin}/account/avatar`, {
    headers,
    multipart: { file: { name: 'oversized.png', mimeType: 'image/png', buffer: Buffer.alloc(5 * 1024 * 1024 + 1) } },
  })).status()).toBe(413);
});

test('the portal logs out every device from the sessions card', async ({ page }) => {
  await login(page, 'google');
  await page.goto(`${origin}/client`);
  await page.locator('form[action^="/logout/all"] button[type="submit"]').click();
  await expect(page).toHaveURL(`${origin}/client`);
  await expect(page.getByText('계정 설정을 보려면 로그인하세요.')).toBeVisible();
  expect((await page.request.get(`${origin}/me`)).status()).toBe(401);
});

test('the portal logout button lands on the signed-out portal, not a 400', async ({ page }) => {
  await login(page, 'google');
  await page.goto(`${origin}/client`);
  await page.locator('footer form[action^="/logout"] button[type="submit"]').click();
  await expect(page).toHaveURL(`${origin}/client`);
  await expect(page.getByText('계정 설정을 보려면 로그인하세요.')).toBeVisible();
  expect((await page.request.get(`${origin}/me`)).status()).toBe(401);
});

test('logout without client_id redirects to the portal instead of unknown client', async ({ page }) => {
  await login(page, 'google');
  await page.goto(`${origin}/client`);
  const csrf = (await page.context().cookies(origin)).find((cookie) => cookie.name === 'csrf')!.value;
  const redirect = await page.request.post(`${origin}/logout?csrf=${encodeURIComponent(csrf)}`, { maxRedirects: 0 });
  expect(redirect.status()).toBe(302);
  expect(redirect.headers().location).toBe(`${origin}/client`);
  expect((await page.request.get(redirect.headers().location!)).status()).toBe(401);
});

test('the portal name form rejects a too-short name and says so in the portal', async ({ page }) => {
  await login(page, 'google');
  await page.goto(`${origin}/client`);
  const csrf = (await page.context().cookies(origin)).find((cookie) => cookie.name === 'csrf')!.value;
  const response = await page.request.post(`${origin}/account/profile?csrf=${encodeURIComponent(csrf)}`, {
    form: { name: 'a' },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(302);
  expect(response.headers().location).toBe('/client?notice=name_invalid');

  await page.goto(`${origin}/client?notice=name_invalid`);
  await expect(page.getByRole('alert')).toHaveText('이름은 2–40자로 입력해주세요.');
});

test('onboarding name submission redirects back to the originating app return_to', async ({ page }) => {
  const users = app.get(UsersService) as unknown as FakeUsers;
  users.deleted = false;
  users.profileCompleted = false;
  const targetReturnTo = `${origin}/logged-in?from=app`;
  try {
    await page.goto(`${origin}/login?client_id=alpha&return_to=${encodeURIComponent(targetReturnTo)}`);
    await page.locator('a[href*="/login/google"]').click();
    await expect(page).toHaveURL(/\/client\?onboarding=1/);
    const onboardingUrl = new URL(page.url());
    expect(onboardingUrl.searchParams.get('client_id')).toBe('alpha');
    expect(onboardingUrl.searchParams.get('return_to')).toBe(targetReturnTo);

    await page.locator('input[name="name"]').fill('신규유저');
    await page.locator('form[action^="/account/profile"] button[type="submit"]').click();
    await expect(page).toHaveURL(targetReturnTo);
    expect(users.profileCompleted).toBe(true);
    expect(users.name).toBe('신규유저');
  } finally {
    users.profileCompleted = true;
    users.deleted = false;
  }
});

test('onboarding preserves return_to across name validation failure and redirects on retry', async ({ page }) => {
  const users = app.get(UsersService) as unknown as FakeUsers;
  users.deleted = false;
  users.profileCompleted = false;
  const targetReturnTo = `${origin}/logged-in?retry=1`;
  try {
    await page.goto(`${origin}/login?client_id=alpha&return_to=${encodeURIComponent(targetReturnTo)}`);
    await page.locator('a[href*="/login/google"]').click();
    await expect(page).toHaveURL(/\/client\?onboarding=1/);

    const csrf = (await page.context().cookies(origin)).find((cookie) => cookie.name === 'csrf')!.value;
    const failed = await page.request.post(`${origin}/account/profile?csrf=${encodeURIComponent(csrf)}`, {
      form: { name: 'a', client_id: 'alpha', return_to: targetReturnTo },
      maxRedirects: 0,
    });
    expect(failed.status()).toBe(302);
    const failedUrl = new URL(failed.headers().location!, origin);
    expect(failedUrl.pathname).toBe('/client');
    expect(failedUrl.searchParams.get('notice')).toBe('name_invalid');
    expect(failedUrl.searchParams.get('client_id')).toBe('alpha');
    expect(failedUrl.searchParams.get('return_to')).toBe(targetReturnTo);

    await page.goto(failedUrl.toString());
    await expect(page.getByRole('alert')).toHaveText('이름은 2–40자로 입력해주세요.');
    await expect(page.locator('input[name="client_id"]')).toHaveValue('alpha');
    await expect(page.locator('input[name="return_to"]')).toHaveValue(targetReturnTo);

    await page.locator('input[name="name"]').fill('재입력유저');
    await page.locator('form[action^="/account/profile"] button[type="submit"]').click();
    await expect(page).toHaveURL(targetReturnTo);
  } finally {
    users.profileCompleted = true;
    users.deleted = false;
  }
});

test('onboarding rejects tampered external return_to and falls back to /client', async ({ page }) => {
  const users = app.get(UsersService) as unknown as FakeUsers;
  users.deleted = false;
  users.profileCompleted = false;
  try {
    await login(page, 'google');
    await page.goto(`${origin}/client?onboarding=1&client_id=alpha&return_to=${encodeURIComponent('https://evil.example/phish')}`);
    await expect(page.locator('input[name="client_id"]')).toHaveCount(0);
    await expect(page.locator('input[name="return_to"]')).toHaveCount(0);

    const csrf = (await page.context().cookies(origin)).find((cookie) => cookie.name === 'csrf')!.value;
    const tampered = await page.request.post(`${origin}/account/profile?csrf=${encodeURIComponent(csrf)}`, {
      form: { name: '정상유저', client_id: 'alpha', return_to: 'https://evil.example/phish' },
      maxRedirects: 0,
    });
    expect(tampered.status()).toBe(302);
    expect(tampered.headers().location).toBe('/client?notice=profile_saved');

    const unknownClient = await page.request.post(`${origin}/account/profile?csrf=${encodeURIComponent(csrf)}`, {
      form: { name: '정상유저', client_id: 'missing', return_to: `${origin}/logged-in` },
      maxRedirects: 0,
    });
    expect(unknownClient.status()).toBe(302);
    expect(unknownClient.headers().location).toBe('/client?notice=profile_saved');

    const inactiveClient = await page.request.post(`${origin}/account/profile?csrf=${encodeURIComponent(csrf)}`, {
      form: { name: '정상유저', client_id: 'inactive', return_to: `${origin}/logged-in` },
      maxRedirects: 0,
    });
    expect(inactiveClient.status()).toBe(302);
    expect(inactiveClient.headers().location).toBe('/client?notice=profile_saved');
  } finally {
    users.profileCompleted = true;
    users.deleted = false;
  }
});

test('logout, all-session logout, suspended membership, and deletion are enforced', async ({ page }) => {
  await login(page, 'google');
  await page.request.get(`${origin}/me?client_id=alpha`);
  const csrf = await page.context().cookies(origin).then((cookies) => cookies.find((cookie) => cookie.name === 'csrf')?.value);
  expect(csrf).toBeTruthy();
  expect((await page.request.post(`${origin}/logout?client_id=alpha`, { headers: { 'x-csrf-token': csrf! }, maxRedirects: 0 })).status()).toBe(302);
  await login(page, 'google');
  await page.request.get(`${origin}/me?client_id=alpha`);
  expect((await page.request.post(`${origin}/logout/all`, { headers: { 'x-csrf-token': (await page.context().cookies(origin)).find((cookie) => cookie.name === 'csrf')!.value }, maxRedirects: 0 })).status()).toBe(302);
  await login(page, 'google');
  await page.request.get(`${origin}/me?client_id=alpha`);
  (app.get(MembershipsService) as unknown as FakeMemberships).suspend('alpha');
  const suspended = await page.request.get(`${origin}/verify?client_id=alpha`, { headers: { 'x-app-secret': APP_SECRET } });
  expect(suspended.status()).toBe(403);
  const deleteCsrf = (await page.context().cookies(origin)).find((cookie) => cookie.name === 'csrf')!.value;
  expect((await page.request.post(`${origin}/account/delete`, { headers: { 'x-csrf-token': deleteCsrf } })).status()).toBe(204);
  expect((await page.request.get(`${origin}/me`)).status()).toBe(401);
});

test('account deletion requires confirmation and reports only a successful response', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  app.get(UsersService).deleted = false;
  await login(page, 'google');
  await page.goto(`${origin}/client`);
  let calls = 0;
  page.on('request', (request) => { if (request.url().endsWith('/account/delete')) calls++; });
  const entry = page.getByRole('button', { name: '전체 계정 탈퇴' });
  await entry.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/비동기적으로 정리/)).toBeVisible();
  await expect(dialog.getByText(/외부 서비스의 원본 데이터는 삭제되지/)).toBeVisible();
  await expect(page.getByRole('button', { name: '취소' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(entry).toBeFocused();
  expect(calls).toBe(0);
  expect((await page.request.get(`${origin}/account`)).status()).toBe(200);
  await entry.click();
  await page.getByRole('button', { name: '취소' }).click();
  expect(calls).toBe(0);
  await entry.click();
  await page.getByRole('button', { name: '최종 탈퇴 확인' }).click();
  await expect(page.getByRole('heading', { name: '전체 계정 탈퇴가 완료되었습니다' })).toBeVisible();
  expect(calls).toBe(1);
  expect((await page.request.get(`${origin}/account`)).status()).toBe(401);
  expect((await page.request.get(`${origin}/client`)).status()).toBe(401);
});

test('an onboarding user can cancel or confirm account deletion', async ({ page }) => {
  const users = app.get(UsersService) as unknown as FakeUsers;
  users.deleted = false;
  users.profileCompleted = false;
  try {
    await login(page, 'google');
    await page.goto(`${origin}/client`);
    await expect(page.getByRole('heading', { name: '이름을 등록해주세요' })).toBeVisible();
    let calls = 0;
    page.on('request', (request) => { if (request.url().endsWith('/account/delete')) calls++; });
    const entry = page.getByRole('button', { name: '전체 계정 탈퇴' });
    await entry.click();
    await expect(page.getByRole('button', { name: '취소' })).toBeFocused();
    await page.getByRole('button', { name: '취소' }).click();
    await expect(entry).toBeFocused();
    expect(calls).toBe(0);
    expect((await page.request.get(`${origin}/account`)).status()).toBe(200);
    expect(users.deleted).toBe(false);
    await entry.click();
    await page.getByRole('button', { name: '최종 탈퇴 확인' }).click();
    await expect(page.getByRole('heading', { name: '전체 계정 탈퇴가 완료되었습니다' })).toBeFocused();
    expect(calls).toBe(1);
    expect(users.deleted).toBe(true);
    expect((await page.request.get(`${origin}/account`)).status()).toBe(401);
    expect((await page.request.get(`${origin}/client`)).status()).toBe(401);
  } finally {
    users.profileCompleted = true;
    users.deleted = false;
  }
});

test('account deletion failures remain uncertain and do not show success', async ({ page }) => {
  app.get(UsersService).deleted = false;
  await login(page, 'google');
  for (const status of [401, 403, 500, 0]) {
    await page.goto(`${origin}/client`);
    if (status === 403) {
      const otherTab = await page.context().newPage();
      await otherTab.goto(`${origin}/client`);
      await otherTab.close();
    } else {
      await page.route('**/account/delete', async (route) => {
        if (status === 0) await route.abort();
        else await route.fulfill({ status });
      });
    }
    await page.getByRole('button', { name: '전체 계정 탈퇴' }).click();
    await page.getByRole('button', { name: '최종 탈퇴 확인' }).click();
    const errorMessage = status === 403 ? '계정센터를 새로고침' : '탈퇴 결과를 확인할 수 없습니다';
    await expect(page.getByRole('alert').filter({ hasText: errorMessage })).toBeFocused();
    await expect(page.getByRole('heading', { name: '전체 계정 탈퇴가 완료되었습니다' })).toHaveCount(0);
    await page.getByRole('button', { name: '닫기' }).click();
    await page.unroute('**/account/delete');
  }
  expect((await page.request.get(`${origin}/account`)).status()).toBe(200);
});

test('pending account deletion prevents duplicate submission', async ({ page }) => {
  app.get(UsersService).deleted = false;
  await login(page, 'google');
  await page.goto(`${origin}/client`);
  let calls = 0;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/account/delete', async (route) => {
    calls++;
    await pending;
    await route.fulfill({ status: 500 });
  });
  await page.getByRole('button', { name: '전체 계정 탈퇴' }).click();
  const confirm = page.getByRole('button', { name: '최종 탈퇴 확인' });
  await confirm.click();
  await expect(confirm).toBeDisabled();
  await expect(page.getByRole('status')).toBeFocused();
  await expect(page.getByRole('status')).toHaveText('탈퇴 요청을 처리하고 있습니다.');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(calls).toBe(1);
  release();
  await expect(page.getByRole('alert').filter({ hasText: '탈퇴 결과를 확인할 수 없습니다' })).toBeVisible();
});

test('account deletion times out without claiming success when the response is lost', async ({ page }) => {
  const users = app.get(UsersService) as unknown as FakeUsers;
  users.deleted = false;
  await page.clock.install();
  await login(page, 'google');
  await page.goto(`${origin}/client`);

  let acknowledgeDeletion!: (status: number) => void;
  const deletedOnServer = new Promise<number>((resolve) => { acknowledgeDeletion = resolve; });
  let releaseRoute!: () => void;
  const responseLost = new Promise<void>((resolve) => { releaseRoute = resolve; });
  await page.route('**/account/delete', async (route) => {
    const response = await route.fetch();
    acknowledgeDeletion(response.status());
    await responseLost;
  });

  try {
    const entry = page.getByRole('button', { name: '전체 계정 탈퇴' });
    const confirm = page.getByRole('button', { name: '최종 탈퇴 확인' });
    const error = page.getByRole('alert').filter({ hasText: '탈퇴 결과를 확인할 수 없습니다' });
    await entry.click();
    await confirm.click();
    expect(await deletedOnServer).toBe(204);
    expect(users.deleted).toBe(true);
    expect((await page.request.get(`${origin}/account`)).status()).toBe(401);

    await page.clock.fastForward(30_000);
    await expect(error).toBeFocused();
    await expect(page.getByRole('heading', { name: '전체 계정 탈퇴가 완료되었습니다' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(entry).toBeFocused();
    await entry.click();
    await expect(error).toBeFocused();
    await expect(confirm).toBeDisabled();
  } finally {
    releaseRoute();
    users.deleted = false;
  }
});
