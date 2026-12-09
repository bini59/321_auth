import type { Request, Response } from 'express';
import { LOCALE_COOKIE, localeCookieOptions } from './cookies';

export type Locale = 'ko' | 'en';

export const DEFAULT_LOCALE: Locale = 'ko';

/**
 * Normalize a raw locale string (query param or cookie) to a supported Locale.
 * Accepts exact 'ko' / 'en' (case-insensitive, trimmed). Unknown values return null.
 */
export function parseLocale(value: unknown): Locale | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'ko' || normalized === 'en') return normalized;
  return null;
}

/**
 * Parse an HTTP Accept-Language header and return the highest-priority supported Locale.
 * Respects q-values (0..1); entries with q=0 are ignored.
 */
export function parseAcceptLanguage(header: unknown): Locale | null {
  if (typeof header !== 'string' || !header.trim()) return null;

  const candidates: Array<{ locale: Locale; q: number; index: number }> = [];
  const parts = header.split(',');

  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i].trim();
    if (!raw) continue;
    const [tagPart, ...params] = raw.split(';');
    const primary = tagPart.trim().toLowerCase().split('-')[0];
    if (primary !== 'ko' && primary !== 'en') continue;

    let q = 1;
    for (const param of params) {
      const [k, v] = param.split('=').map((s) => s.trim().toLowerCase());
      if (k === 'q' && v) {
        const parsed = Number(v);
        if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 1) {
          q = parsed;
        }
      }
    }
    if (q <= 0) continue;
    candidates.push({ locale: primary, q, index: i });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => (b.q !== a.q ? b.q - a.q : a.index - b.index));
  return candidates[0].locale;
}

export interface LocaleRequestLike {
  query?: Record<string, unknown>;
  cookies?: Record<string, unknown>;
  headers?: Record<string, unknown>;
}

/**
 * Resolve locale with priority:
 * 1. `?lang=en|ko` query parameter
 * 2. `auth_lang` cookie
 * 3. `Accept-Language` header
 * 4. Default `'ko'`
 */
export function detectLocale(req: LocaleRequestLike): { locale: Locale; fromQuery: boolean } {
  const queryLang = parseLocale(req.query?.lang);
  if (queryLang) return { locale: queryLang, fromQuery: true };

  const cookieLang = parseLocale(req.cookies?.[LOCALE_COOKIE]);
  if (cookieLang) return { locale: cookieLang, fromQuery: false };

  const headerLang = parseAcceptLanguage(req.headers?.['accept-language']);
  if (headerLang) return { locale: headerLang, fromQuery: false };

  return { locale: DEFAULT_LOCALE, fromQuery: false };
}

/**
 * Resolve locale for an Express request and persist it in the locale cookie
 * when explicitly selected via `?lang=ko|en`.
 */
export function resolveLocale(req: Request, res: Response): Locale {
  const { locale, fromQuery } = detectLocale(req);
  if (fromQuery) {
    res.cookie(LOCALE_COOKIE, locale, localeCookieOptions());
  }
  return locale;
}

/**
 * Build a safe relative href that preserves the current path and query parameters
 * while switching `lang` to `target`.
 */
export function buildLangHref(currentUrl: string | undefined, target: Locale): string {
  if (!currentUrl) return `?lang=${target}`;
  const normalized = `/${currentUrl.replace(/^\/+/, '')}`;
  try {
    const url = new URL(normalized, 'http://localhost');
    if (url.origin !== 'http://localhost') return `?lang=${target}`;
    url.searchParams.set('lang', target);
    const safePath = `/${url.pathname.replace(/^\/+/, '')}`;
    return `${safePath}${url.search}`;
  } catch {
    return `?lang=${target}`;
  }
}
