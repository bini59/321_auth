import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import { Module, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import type { Request, Response } from 'express';
import { LOCALE_COOKIE, localeCookieOptions } from './cookies';
import { buildLangHref, detectLocale, parseAcceptLanguage, parseLocale, resolveLocale } from './i18n';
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

describe('parseLocale', () => {
  it('accepts ko and en case-insensitively with whitespace trimmed', () => {
    expect(parseLocale('ko')).toBe('ko');
    expect(parseLocale('en')).toBe('en');
    expect(parseLocale(' EN ')).toBe('en');
    expect(parseLocale('Ko')).toBe('ko');
  });

  it('rejects unsupported values and non-strings', () => {
    expect(parseLocale('fr')).toBeNull();
    expect(parseLocale('en-US')).toBeNull();
    expect(parseLocale('')).toBeNull();
    expect(parseLocale(null)).toBeNull();
    expect(parseLocale(undefined)).toBeNull();
    expect(parseLocale(['en'])).toBeNull();
  });
});

describe('parseAcceptLanguage', () => {
  it('selects the highest quality supported language', () => {
    expect(parseAcceptLanguage('en-US,en;q=0.9,ko;q=0.8')).toBe('en');
    expect(parseAcceptLanguage('ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7')).toBe('ko');
    expect(parseAcceptLanguage('fr-FR,fr;q=0.9,en;q=0.8')).toBe('en');
    expect(parseAcceptLanguage('en;q=0.5,ko;q=0.9')).toBe('ko');
  });

  it('ignores languages with q=0, malformed empty q, and returns null when none match', () => {
    expect(parseAcceptLanguage('ko;q=0,en;q=0.5')).toBe('en');
    expect(parseAcceptLanguage('en;q=')).toBe('en');
    expect(parseAcceptLanguage('ja,zh-CN;q=0.9')).toBeNull();
    expect(parseAcceptLanguage('')).toBeNull();
    expect(parseAcceptLanguage(undefined)).toBeNull();
  });
});

describe('detectLocale', () => {
  it('follows priority: query > cookie > Accept-Language > default ko', () => {
    expect(
      detectLocale({
        query: { lang: 'en' },
        cookies: { [LOCALE_COOKIE]: 'ko' },
        headers: { 'accept-language': 'ko-KR,ko;q=0.9' },
      }),
    ).toEqual({ locale: 'en', fromQuery: true });

    expect(
      detectLocale({
        query: {},
        cookies: { [LOCALE_COOKIE]: 'en' },
        headers: { 'accept-language': 'ko-KR,ko;q=0.9' },
      }),
    ).toEqual({ locale: 'en', fromQuery: false });

    expect(
      detectLocale({
        query: {},
        cookies: {},
        headers: { 'accept-language': 'en-GB,en;q=0.9' },
      }),
    ).toEqual({ locale: 'en', fromQuery: false });

    expect(detectLocale({ query: {}, cookies: {}, headers: {} })).toEqual({
      locale: 'ko',
      fromQuery: false,
    });
  });

  it('falls through when query or cookie holds an unsupported value', () => {
    expect(
      detectLocale({
        query: { lang: 'ja' },
        cookies: { [LOCALE_COOKIE]: 'en' },
        headers: { 'accept-language': 'ko' },
      }),
    ).toEqual({ locale: 'en', fromQuery: false });

    expect(
      detectLocale({
        query: { lang: 'ja' },
        cookies: { [LOCALE_COOKIE]: 'de' },
        headers: { 'accept-language': 'en-US' },
      }),
    ).toEqual({ locale: 'en', fromQuery: false });
  });
});

describe('resolveLocale', () => {
  it('sets the locale cookie when ?lang is explicitly provided', () => {
    const res = { cookie: vi.fn() } as unknown as Response;
    const req = { query: { lang: 'en' }, cookies: {}, headers: {} } as unknown as Request;
    expect(resolveLocale(req, res)).toBe('en');
    expect(res.cookie).toHaveBeenCalledWith(LOCALE_COOKIE, 'en', localeCookieOptions());
  });

  it('does not overwrite the cookie when locale comes from cookie, header, or default', () => {
    const res = { cookie: vi.fn() } as unknown as Response;
    const req = {
      query: {},
      cookies: { [LOCALE_COOKIE]: 'en' },
      headers: { 'accept-language': 'ko' },
    } as unknown as Request;
    expect(resolveLocale(req, res)).toBe('en');
    expect(res.cookie).not.toHaveBeenCalled();
  });
});

describe('buildLangHref', () => {
  it('preserves existing path and query parameters while switching lang', () => {
    expect(buildLangHref('/login?client_id=archive&return_to=https%3A%2F%2Fa.dev', 'en')).toBe(
      '/login?client_id=archive&return_to=https%3A%2F%2Fa.dev&lang=en',
    );
    expect(buildLangHref('/login?client_id=archive&lang=en', 'ko')).toBe(
      '/login?client_id=archive&lang=ko',
    );
    expect(buildLangHref('/client', 'en')).toBe('/client?lang=en');
  });

  it('returns a relative query link when currentUrl is empty and neutralizes protocol-relative URLs', () => {
    expect(buildLangHref('', 'en')).toBe('?lang=en');
    expect(buildLangHref('//evil.example/login?a=1', 'en')).toBe('/evil.example/login?a=1&lang=en');
    expect(buildLangHref('/a/..//evil.example', 'en')).toBe('/evil.example?lang=en');
  });
});

describe('Auth & Account controller locale persistence', () => {
  let app: INestApplication;
  let baseUrl: string;
  let profileCompleted = false;

  const CLIENT = {
    client_id: 'archive',
    name: 'Archive',
    logo_url: null,
    theme_color: null,
    allowed_origins: ['https://archive.bini59.dev'],
    default_redirect: 'https://archive.bini59.dev/',
    auto_provision: true,
    onboarding_path: null,
    secret_hash: '',
    is_active: true,
  };

  class StubClients {
    async find(id: string) {
      return id === 'archive' ? CLIENT : null;
    }
  }
  class StubOidc {
    validateReturnTo(returnTo: string | undefined, client: { allowed_origins: string[]; default_redirect: string }) {
      return validateReturnTo(returnTo, client);
    }
  }
  class StubSessions {
    async get(sid: string) {
      return sid === 'valid-sid' ? { userId: 'user-1', ua: 'Chrome', ip: '127.0.0.1', lastSeenAt: Date.now() } : null;
    }
    async listForUser() {
      return [{ id: 'valid-sid', current: true, lastSeenAt: Date.now(), ua: 'Mozilla/5.0 Chrome/124.0', ip: '127.0.0.1' }];
    }
  }
  class StubUsers {
    async findById() {
      return {
        id: 'user-1',
        email: 'user@example.test',
        name: profileCompleted ? 'Jane Doe' : null,
        avatar_url: null,
        profile_completed_at: profileCompleted ? new Date() : null,
      };
    }
    async identities() {
      return [{ provider: 'google' }];
    }
  }
  class StubMemberships {
    async listForUser() {
      return [];
    }
  }
  class StubAdminSessions {}
  class StubProfile {}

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
      { provide: MembershipsService, useClass: StubMemberships },
      { provide: AdminSessionService, useClass: StubAdminSessions },
      { provide: ProfileService, useClass: StubProfile },
      AppSecretGuard,
      CsrfGuard,
    ],
  })
  class TestModule {}

  beforeAll(async () => {
    app = await NestFactory.create(TestModule, { logger: false });
    app.use(cookieParser());
    await app.listen(0, '127.0.0.1');
    const addr = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  it('sets auth_lang cookie on /login?lang=en and persists English through onboarding and account portal', async () => {
    const loginRes = await fetch(
      `${baseUrl}/login?client_id=archive&return_to=${encodeURIComponent('https://archive.bini59.dev/home')}&lang=en`,
    );
    expect(loginRes.status).toBe(200);
    const loginHtml = await loginRes.text();
    expect(loginHtml).toContain('<html lang="en">');
    expect(loginHtml).toContain('Sign in to Archive');
    expect(loginHtml).not.toMatch(/[가-힣]/);

    const setCookies = loginRes.headers.getSetCookie();
    const langCookie = setCookies.find((c) => c.startsWith(`${LOCALE_COOKIE}=en`));
    expect(langCookie).toBeDefined();

    // Onboarding screen inherits language from auth_lang cookie
    profileCompleted = false;
    const onboardingRes = await fetch(`${baseUrl}/client?onboarding=1`, {
      headers: { cookie: `sid=valid-sid; ${LOCALE_COOKIE}=en` },
    });
    expect(onboardingRes.status).toBe(200);
    const onboardingHtml = await onboardingRes.text();
    expect(onboardingHtml).toContain('<html lang="en">');
    expect(onboardingHtml).toContain('Enter your name');
    expect(onboardingHtml).not.toMatch(/[가-힣]/);

    // Account portal inherits language from auth_lang cookie
    profileCompleted = true;
    const portalRes = await fetch(`${baseUrl}/client`, {
      headers: { cookie: `sid=valid-sid; ${LOCALE_COOKIE}=en` },
    });
    expect(portalRes.status).toBe(200);
    const portalHtml = await portalRes.text();
    expect(portalHtml).toContain('<html lang="en">');
    expect(portalHtml).toContain('Sign-in methods');
    expect(portalHtml).not.toMatch(/[가-힣]/);
  });

  it('uses Accept-Language header when no query or cookie is present and defaults to ko', async () => {
    const enRes = await fetch(`${baseUrl}/client`, {
      headers: { 'accept-language': 'en-US,en;q=0.9' },
    });
    expect(enRes.status).toBe(401);
    const enHtml = await enRes.text();
    expect(enHtml).toContain('<html lang="en">');
    expect(enHtml).toContain('Sign in to bini59.dev Account');
    expect(enHtml).not.toMatch(/[가-힣]/);

    const koRes = await fetch(`${baseUrl}/client`, {
      headers: { 'accept-language': 'ja,fr;q=0.8' },
    });
    expect(koRes.status).toBe(401);
    const koHtml = await koRes.text();
    expect(koHtml).toContain('<html lang="ko">');
    expect(koHtml).toContain('bini59.dev 계정에 로그인');
  });
});
