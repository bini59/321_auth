import { describe, expect, it } from 'vitest';
import { ENV } from '../config/env';
import { renderLoginPage } from './login-page';

const CLIENT = { name: 'Archive', logo_url: null };

describe('renderLoginPage', () => {
  it('shows the return host', () => {
    const html = renderLoginPage(CLIENT, 'archive', 'https://archive.bini59.dev/home');
    expect(html).toContain('archive.bini59.dev');
  });

  it('uses the shared static logo when the client has none', () => {
    const html = renderLoginPage(CLIENT, 'archive', 'https://archive.bini59.dev/home');
    expect(html).toContain(`<span class="lmark" aria-hidden="true"><img src="${ENV.staticOrigin}/logo/logo-128.png" alt="">`);
  });

  it('renders the logo when the client has one', () => {
    const html = renderLoginPage(
      { ...CLIENT, logo_url: 'https://static.example/logo.png' },
      'archive',
      'https://archive.bini59.dev/',
    );
    expect(html).toContain('https://static.example/logo.png');
    expect(html).toContain('<span class="lmark" aria-hidden="true"><img src="https://static.example/logo.png"');
    expect(html).not.toContain('/logo/logo-128.png');
  });

  it('keeps the branded provider buttons and carries client_id plus return_to', () => {
    const html = renderLoginPage(CLIENT, 'archive', 'https://archive.bini59.dev/home');
    expect(html).toContain('oauth-google');
    expect(html).toContain('oauth-kakao');
    expect(html).toContain('Google로 로그인');
    expect(html).toContain('카카오 로그인');
    expect(html).toContain('#fee500');
    expect(html).toContain('client_id=archive');
    expect(html).toContain(`return_to=${encodeURIComponent('https://archive.bini59.dev/home')}`);
  });

  it('unifies pill shape, 48px height, left-fixed mark alignment, and theme-aware Google styling', () => {
    const html = renderLoginPage(CLIENT, 'archive', 'https://archive.bini59.dev/home');
    expect(html).toContain('border-radius:9999px');
    expect(html).toContain('height:48px');
    expect(html).toContain('grid-template-columns:18px minmax(0,1fr) 18px');
    expect(html).toContain(":root[data-theme='dark'] .oauth-google{background:#131314;border-color:#8e918f;color:#e3e3e3");
    expect(html).toContain(":root[data-theme='light'] .oauth-google{background:#ffffff;border-color:#747775;color:#1f1f1f}");
    expect(html).toContain('.oauth-kakao{background:#fee500;border-color:transparent;color:rgba(0,0,0,.85)');
    expect(html).toContain('.oauth-unconfigured{opacity:.45;cursor:not-allowed}');
  });

  it('lets the provider label inherit the brand colour and size instead of the generic .label rule', () => {
    expect(renderLoginPage(CLIENT, 'archive', 'https://archive.bini59.dev/home')).toContain(
      '.oauth .label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center;color:inherit;font-size:inherit}',
    );
  });

  it('escapes the client name and the error code', () => {
    const html = renderLoginPage(
      { ...CLIENT, name: '<script>alert(1)</script>' },
      'archive',
      'https://archive.bini59.dev/',
      '<img onerror=alert(1)>',
    );
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img onerror=alert(1)>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('renders one centered card headed by the client name', () => {
    const html = renderLoginPage(CLIENT, 'archive', 'https://archive.bini59.dev/home');
    expect(html).toContain('<h1 class="ltitle">Archive에 로그인</h1>');
    expect(html).toContain('class="lcard"');
    expect(html).not.toContain('class="lpanel"');
  });

  it('shows where the user is sent back to, with the full URL as a tooltip', () => {
    const html = renderLoginPage(CLIENT, 'archive', 'https://archive.bini59.dev/home');
    expect(html).toContain('→ archive.bini59.dev</span>');
    expect(html).toContain('title="https://archive.bini59.dev/home"');
    expect(html).toContain('bini59.dev 계정으로 계속합니다.');
  });

  it('puts the error above the provider buttons', () => {
    const html = renderLoginPage(CLIENT, 'archive', 'https://archive.bini59.dev/', 'access_denied');
    expect(html).toContain('access_denied');
    expect(html).toContain('role="alert"');
    expect(html.indexOf('access_denied')).toBeLessThan(html.indexOf('class="lbuttons"'));
  });

  it('drops the legacy purple palette in favour of tokens', () => {
    const html = renderLoginPage(CLIENT, 'archive', 'https://archive.bini59.dev/');
    expect(html).not.toContain('#4f46e5');
    expect(html).not.toContain('#f4f5f7');
    expect(html).toContain('--panel');
  });

  it('nonces the inline theme script when a nonce is supplied', () => {
    expect(renderLoginPage(CLIENT, 'archive', 'https://a.bini59.dev/', undefined, 'n0nce')).toContain('<script nonce="n0nce">');
  });

  it('renders lang="ko" and a language toggle by default', () => {
    const html = renderLoginPage(CLIENT, 'archive', 'https://archive.bini59.dev/home', undefined, '', 'ko', '/login?client_id=archive');
    expect(html).toContain('<html lang="ko">');
    expect(html).toContain('data-lang-toggle');
    expect(html).toContain('href="/login?client_id=archive&amp;lang=en"');
  });

  it('renders natural English without leftover Korean text in en mode', () => {
    const html = renderLoginPage(
      CLIENT,
      'archive',
      'https://archive.bini59.dev/home',
      'access_denied',
      '',
      'en',
      '/login?client_id=archive&return_to=https%3A%2F%2Farchive.bini59.dev%2Fhome&lang=en',
    );
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<title>Sign in · Archive</title>');
    expect(html).toContain('<h1 class="ltitle">Sign in to Archive</h1>');
    expect(html).toContain('Continue with your bini59.dev account.');
    expect(html).toContain('Unable to sign in (access_denied)');
    expect(html).toContain('Sign in with Google');
    expect(html).toContain('Login with Kakao');
    expect(html).toContain('aria-label="Language"');
    expect(html).toContain('aria-label="Theme"');
    expect(html).toContain('lang=ko');
    expect(html).not.toMatch(/[가-힣]/);
  });
});
