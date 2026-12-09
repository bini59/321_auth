// 계정 포털/로그인 화면의 공통 셸. admin 콘솔(apps/admin/src)과 같은 디자인 언어를 쓴다.
// 토큰은 디자인 시스템(@bini59/design, src/tokens/theme.css), 컴포넌트 규칙은 apps/admin/src/styles/style.css 에서 옮겨왔다.
import type { Response } from 'express';
import { buildLangHref, type Locale } from './i18n';

const THEME_STORAGE_KEY = 'auth-client.theme';

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** admin 과 분리된 키를 쓰는 FOUC 방지 스크립트. <head> 최상단에 인라인으로 넣는다. */
export const THEME_BOOT_SCRIPT = `(function(){try{var p=localStorage.getItem('${THEME_STORAGE_KEY}')||'system';var d=p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.setAttribute('data-theme',d?'dark':'light');}catch(e){}})();`;

/** use-theme.ts 의 동작(localStorage + matchMedia 구독)을 그대로 옮긴 토글 런타임. */
export const THEME_TOGGLE_SCRIPT = `(function(){var KEY='${THEME_STORAGE_KEY}';var mq=matchMedia('(prefers-color-scheme: dark)');var group=document.querySelector('[data-theme-toggle]');
function read(){try{var v=localStorage.getItem(KEY);return v==='light'||v==='dark'||v==='system'?v:'system';}catch(e){return 'system';}}
function apply(){var p=read();document.documentElement.setAttribute('data-theme',p==='system'?(mq.matches?'dark':'light'):p);if(!group)return;Array.prototype.forEach.call(group.querySelectorAll('[role=radio]'),function(b){b.setAttribute('aria-checked',b.getAttribute('data-value')===p?'true':'false');});}
mq.addEventListener('change',apply);
if(group)group.addEventListener('click',function(e){var b=e.target.closest('[role=radio]');if(!b)return;try{localStorage.setItem(KEY,b.getAttribute('data-value'));}catch(err){}apply();});
apply();})();`;

const TOKENS_CSS = `:root{--grey-50:#f7f8fa;--grey-100:#f2f4f6;--grey-200:#e5e8eb;--grey-300:#d1d6db;--grey-400:#b0b8c1;--grey-500:#8b95a1;--grey-600:#6b7684;--grey-700:#4e5968;--grey-800:#333d4b;--grey-900:#191f28;--grey-950:#101216;--blue-50:#e8f3ff;--blue-100:#c9e2ff;--blue-200:#90c2ff;--blue-300:#64a8ff;--blue-400:#4593fc;--blue-500:#3182f6;--blue-600:#2272eb;--blue-700:#1b64da;--blue-800:#1957c2;--blue-900:#194aa6;--blue-950:#192a42;--green-50:#e8fbf4;--green-100:#c6f6e5;--green-200:#8eedce;--green-300:#52ddb3;--green-400:#20c997;--green-500:#00b87c;--green-600:#009c68;--green-700:#007d54;--green-800:#046344;--green-900:#064e37;--green-950:#032e20;--amber-50:#fff8e6;--amber-100:#ffecc0;--amber-200:#ffdc8a;--amber-300:#ffca57;--amber-400:#ffb72b;--amber-500:#f59f00;--amber-600:#d98600;--amber-700:#b56c00;--amber-800:#915404;--amber-900:#754208;--amber-950:#422202;--red-50:#ffeff0;--red-100:#ffd6d9;--red-200:#ffb0b6;--red-300:#ff8c95;--red-400:#ff6b76;--red-500:#f04452;--red-600:#d92b3a;--red-700:#b81f2d;--red-800:#961a25;--red-900:#7a1720;--red-950:#450a10;--font-sans:'Pretendard Variable',Pretendard,-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo',system-ui,sans-serif;--font-mono:'Geist Mono',ui-monospace,SFMono-Regular,monospace;--radius-sm:6px;--radius:8px;--radius-lg:10px;--radius-xl:20px;--radius-pill:999px}
:root,:root[data-theme='dark']{--bg:var(--grey-950);--panel:#1b1e24;--panel-2:#242830;--raise:#242830;--border:#2a2f38;--border-strong:#383f4b;--fg:var(--grey-100);--fg-2:var(--grey-400);--fg-3:var(--grey-600);--accent:var(--blue-400);--accent-fg:#ffffff;--accent-soft:color-mix(in srgb,var(--accent) 16%,transparent);--ok:var(--green-400);--ok-soft:color-mix(in srgb,var(--ok) 15%,transparent);--warn:var(--amber-400);--warn-soft:color-mix(in srgb,var(--warn) 15%,transparent);--danger:var(--red-400);--danger-soft:color-mix(in srgb,var(--danger) 15%,transparent);--shadow:0 12px 32px rgba(0,0,0,.55);--shadow-card:0 8px 24px rgba(0,0,0,.35);--skel:#1b1e24;--skel-hi:#242830;--seg-active:var(--grey-800);--seg-shadow:none;color-scheme:dark}
:root[data-theme='light']{--bg:var(--grey-100);--panel:#ffffff;--panel-2:var(--grey-50);--raise:#ffffff;--border:var(--grey-200);--border-strong:var(--grey-300);--fg:var(--grey-900);--fg-2:var(--grey-700);--fg-3:var(--grey-500);--accent:var(--blue-700);--accent-fg:#ffffff;--accent-soft:color-mix(in srgb,var(--accent) 10%,transparent);--ok:var(--green-800);--ok-soft:color-mix(in srgb,var(--ok) 11%,transparent);--warn:var(--amber-800);--warn-soft:color-mix(in srgb,var(--warn) 12%,transparent);--danger:var(--red-700);--danger-soft:color-mix(in srgb,var(--danger) 10%,transparent);--shadow:0 12px 32px rgba(0,0,0,.12);--shadow-card:0 6px 20px rgba(0,0,0,.06);--skel:var(--grey-200);--skel-hi:var(--grey-100);--seg-active:#ffffff;--seg-shadow:0 1px 2px rgba(0,0,0,.1);color-scheme:light}
:root[data-theme] body,:root[data-theme] body *{transition:background-color .12s ease,border-color .12s ease,color .12s ease}`;

const BASE_CSS = `*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font-family:var(--font-sans);font-size:14px;line-height:1.5;-webkit-font-smoothing:antialiased}
a{color:var(--accent);text-decoration:none}
a:hover{text-decoration:underline}
input,button,select,textarea{font-family:inherit}
input:focus-visible,button:focus-visible,a:focus-visible,label:focus-within{outline:2px solid var(--accent-soft);outline-offset:1px}
::placeholder{color:var(--fg-3)}
.mono{font-family:var(--font-mono)}
.muted{color:var(--fg-2)}
.dim{color:var(--fg-3)}
.spacer{flex:1}
h1,h2,p{margin:0}`;

const COMPONENT_CSS = `.topbar{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:14px;height:52px;padding:0 22px;border-bottom:1px solid var(--border);background:var(--bg)}
.brand{display:flex;align-items:center;gap:9px;min-width:0}
.brand-mark{width:24px;height:24px;border-radius:6px;background:var(--fg);color:var(--bg);display:grid;place-items:center;font-weight:700;font-size:12px;flex:none}
.brand-name{font-size:13px;font-weight:600;letter-spacing:-.01em}
.brand-host{font-size:11.5px;color:var(--fg-3)}
.avatar{width:28px;height:28px;border-radius:50%;background:var(--panel-2);border:1px solid var(--border);display:grid;place-items:center;font-size:11.5px;font-weight:600;color:var(--fg-2);overflow:hidden;flex:none}
.avatar img{width:100%;height:100%;object-fit:cover;display:block}
.seg{display:flex;gap:2px;padding:3px;border:1px solid var(--border);border-radius:9px;background:var(--panel-2)}
.seg button,.seg a{flex:1;height:26px;display:grid;place-items:center;padding:0;border:0;border-radius:6px;cursor:pointer;background:transparent;color:var(--fg-3);text-decoration:none}
.seg a{padding:0 8px;font-size:11.5px;font-weight:600;letter-spacing:.02em}
.seg a:hover{color:var(--fg);text-decoration:none}
.seg button[aria-checked='true'],.seg a[aria-current='true']{background:var(--seg-active);color:var(--fg);box-shadow:var(--seg-shadow)}
.page{max-width:620px;margin:0 auto;padding:30px 20px 90px}
.page-head{margin-bottom:16px}
.page-head h1{font-size:21px;font-weight:600;letter-spacing:-.02em}
.page-head p{margin-top:5px;color:var(--fg-2);font-size:13px}
.stack{display:grid;gap:12px}
.card{border:1px solid var(--border);border-radius:10px;background:var(--panel);overflow:hidden}
.card-head{display:flex;align-items:center;gap:10px;padding:11px 14px;border-bottom:1px solid var(--border);font-size:13px;font-weight:500}
.card-body{padding:16px}
.card-foot{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 14px;border-top:1px solid var(--border);background:var(--panel-2)}
.rows{display:grid}
.row{display:flex;align-items:center;gap:11px;padding:11px 14px;border-bottom:1px solid var(--border);min-width:0}
.row:last-child{border-bottom:0}
.row-main{min-width:0;display:grid;gap:2px}
.row-title{font-size:13px}
.row-sub{font-size:11.5px;color:var(--fg-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row-aside{margin-left:auto;text-align:right;font-size:11.5px;color:var(--fg-3);flex:none}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 12px;border:1px solid var(--border-strong);border-radius:8px;background:var(--raise);color:var(--fg);font-size:13px;cursor:pointer;white-space:nowrap;text-decoration:none}
.btn:hover{background:var(--panel-2);text-decoration:none}
.btn--sm{height:26px;padding:0 9px;font-size:12px;border-radius:6px;color:var(--fg-2)}
.btn--primary{background:var(--fg);color:var(--bg);border-color:transparent;font-weight:500}
.btn--primary:hover{opacity:.88;background:var(--fg)}
.btn--danger{border-color:var(--danger);background:var(--danger-soft);color:var(--danger)}
.btn--ghost{border-color:transparent;background:transparent;color:var(--fg-2)}
.btn--block{width:100%}
.field{display:grid;gap:6px}
.label{font-size:12px;color:var(--fg-2)}
.input{height:32px;padding:0 10px;border:1px solid var(--border-strong);border-radius:7px;background:var(--bg);color:var(--fg);font-size:13px;width:100%}
.input[readonly]{background:var(--panel-2);border-color:var(--border);color:var(--fg-2)}
.badge{display:inline-block;font-size:11.5px;padding:2px 8px;border-radius:20px;background:var(--panel-2);color:var(--fg-3)}
.badge--ok{background:var(--accent-soft);color:var(--accent)}
.dot{width:6px;height:6px;border-radius:50%;flex:none;background:var(--fg-3)}
.dot--ok{background:var(--ok);box-shadow:0 0 0 3px var(--ok-soft)}
.dot--warn{background:var(--warn)}
.hint{font-size:11.5px;color:var(--fg-3)}
.note{font-size:12px;color:var(--fg-3)}
.alert{margin:0 0 14px;padding:9px 12px;border:1px solid;border-radius:8px;font-size:13px}
.alert:only-child{margin-bottom:0}
.alert--ok{border-color:var(--ok);background:var(--ok-soft);color:var(--ok)}
.alert--error{border-color:var(--danger);background:var(--danger-soft);color:var(--danger)}
.empty{padding:22px 14px;text-align:center;font-size:12.5px;color:var(--fg-3)}
.centered{min-height:100vh;display:grid;place-items:center;padding:24px 20px}
.solo{width:100%}
.solo-card{border:1px solid var(--border);border-radius:12px;background:var(--panel);padding:26px}
.solo-card h1{font-size:19px;font-weight:600;letter-spacing:-.02em}
.solo-card p{margin-top:6px;color:var(--fg-2);font-size:13.5px}
.solo-foot{display:flex;align-items:center;gap:8px;margin-top:18px;padding-top:16px;border-top:1px solid var(--border);color:var(--fg-3);font-size:12px}
.page-foot{display:flex;align-items:center;gap:10px;margin-top:18px;padding-top:14px;border-top:1px solid var(--border);color:var(--fg-3);font-size:12px}`;

/** 로그인 화면 전용 셸. 서비스 카드 하나를 가운데 둔다. */
const LOGIN_SHELL_CSS = `.lpage{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column}
.lpage .topbar{position:static;border-bottom:0;background:transparent}
.lstage{flex:1;display:grid;grid-template-columns:minmax(0,1fr);place-items:center;padding:16px 20px 64px}
.lcard{width:100%;max-width:400px;padding:36px 32px 24px;border:1px solid var(--border);border-radius:var(--radius-xl);background:var(--panel);box-shadow:var(--shadow-card);display:grid;grid-template-columns:minmax(0,1fr);justify-items:center;text-align:center}
.lmark{width:56px;height:56px;border-radius:14px;border:1px solid var(--border);background:var(--panel-2);display:grid;place-items:center;margin-bottom:18px;font-size:22px;font-weight:700;overflow:hidden}
.lmark--brand{background:var(--fg);color:var(--bg);border-color:transparent}
.lmark img{width:100%;height:100%;object-fit:cover;display:block}
.ltitle{font-size:22px;font-weight:700;letter-spacing:-.025em;line-height:1.3;color:var(--fg);text-wrap:balance;overflow-wrap:anywhere}
.lhost{margin-top:6px;font-size:12px;color:var(--fg-3)}
.lnotice{margin:8px 0 24px;font-size:14px;line-height:1.5;color:var(--fg-2);text-wrap:balance}
.lcard .alert{width:100%;margin:0 0 16px;padding:10px 14px;border-radius:var(--radius-lg);font-size:13px;line-height:1.45;text-align:left}
.lbuttons{width:100%;display:grid;gap:12px}
.lbuttons .oauth{margin:0}
.lfoot{width:100%;margin-top:24px;padding-top:16px;border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px 12px;font-size:12px;line-height:1.4;color:var(--fg-3);text-align:left}
.lrow{display:inline-flex;align-items:center;gap:7px;min-width:0;flex-shrink:0}
.ltrunc{min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--fg-2)}
@media (max-width:480px){.topbar{gap:8px;padding:0 16px}.lpage .topbar{padding:0 16px}.lstage{padding:12px 16px 40px}.lcard{padding:28px 20px 20px;border-radius:16px}.ltitle{font-size:20px}}`;

export function loginShellCss(): string {
  return LOGIN_SHELL_CSS;
}

/**
 * 두 로그인 화면(`/client` 비로그인, `/login` 앱별)의 공통 레이아웃.
 * mark/footer/block 은 이미 이스케이프된 HTML 을 받는다.
 */
export function loginShell(options: {
  mark: string;
  name: string;
  host?: string;
  footer: string;
  notice: string;
  buttons: string;
  block?: string;
  locale?: Locale;
  currentUrl?: string;
}): string {
  const locale = options.locale ?? 'ko';
  const heading = locale === 'en'
    ? `Sign in to ${escapeHtml(options.name)}`
    : `${escapeHtml(options.name)}에 로그인`;
  const host = options.host ? `<span class="lhost mono">${escapeHtml(options.host)}</span>` : '';
  return `<div class="lpage">${topbar({ locale, currentUrl: options.currentUrl })}<main class="lstage"><section class="lcard">${options.mark}
<h1 class="ltitle">${heading}</h1>${host}
<p class="lnotice">${escapeHtml(options.notice)}</p>${options.block ?? ''}
<div class="lbuttons">${options.buttons}</div>
<div class="lfoot">${options.footer}</div>
</section></main></div>`;
}

export function portalCss(): string {
  return `${TOKENS_CSS}\n${BASE_CSS}\n${COMPONENT_CSS}`;
}

/** helmet 이 붙인 per-request nonce. 없으면 빈 문자열(테스트 하네스처럼 CSP 없는 환경). */
export function cspNonce(res: Response): string {
  const value = (res.locals as { cspNonce?: unknown } | undefined)?.cspNonce;
  return typeof value === 'string' ? value : '';
}

const SUN_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`;
const MOON_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`;
const SYSTEM_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>`;
export const LOGOUT_ICON = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 17l5-5-5-5M20 12H9M12 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h6"/></svg>`;
export const UPLOAD_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>`;

/**
 * @bini59/design 의 ThemeToggle 과 같은 3단 세그먼트. 서버는 system 을 활성으로 그리고,
 * THEME_TOGGLE_SCRIPT 가 저장된 값으로 aria-checked 를 다시 맞춘다.
 */
export function themeToggle(locale: Locale = 'ko'): string {
  const labels = locale === 'en'
    ? { group: 'Theme', light: 'Light', dark: 'Dark', system: 'System' }
    : { group: '테마', light: '라이트', dark: '다크', system: '시스템' };
  const options: Array<[string, string, string]> = [
    ['light', labels.light, SUN_ICON],
    ['dark', labels.dark, MOON_ICON],
    ['system', labels.system, SYSTEM_ICON],
  ];
  const buttons = options
    .map(([value, label, icon]) =>
      `<button type="button" role="radio" data-value="${value}" aria-checked="${value === 'system'}" title="${label}" aria-label="${label}">${icon}</button>`,
    )
    .join('');
  return `<div class="seg" role="radiogroup" aria-label="${labels.group}" data-theme-toggle>${buttons}</div>`;
}

export function langToggle(locale: Locale = 'ko', currentUrl = ''): string {
  const label = locale === 'en' ? 'Language' : '언어';
  const items: Array<[Locale, string]> = [
    ['ko', 'KO'],
    ['en', 'EN'],
  ];
  const links = items
    .map(([code, text]) => {
      const href = escapeHtml(buildLangHref(currentUrl, code));
      const current = code === locale ? ' aria-current="true"' : '';
      return `<a href="${href}" lang="${code}" hreflang="${code}"${current}>${text}</a>`;
    })
    .join('');
  return `<nav class="seg" aria-label="${label}" data-lang-toggle>${links}</nav>`;
}

export function avatar(url: string | null, name: string | null, size: number, locale: Locale = 'ko'): string {
  const initial = escapeHtml((name || '?').slice(0, 1).toUpperCase());
  const style = ` style="width:${size}px;height:${size}px;font-size:${Math.max(11.5, Math.round(size / 2.6))}px"`;
  const alt = locale === 'en' ? 'Profile photo' : '프로필 사진';
  const inner = url ? `<img src="${escapeHtml(url)}" alt="${alt}">` : initial;
  return `<span class="avatar"${style}>${inner}</span>`;
}

export function topbar(options: {
  avatarUrl?: string | null;
  name?: string | null;
  signedIn?: boolean;
  locale?: Locale;
  currentUrl?: string;
} = {}): string {
  const locale = options.locale ?? 'ko';
  const brandName = locale === 'en' ? 'Account' : '계정';
  const right = options.signedIn ? avatar(options.avatarUrl ?? null, options.name ?? null, 28, locale) : '';
  return `<header class="topbar"><div class="brand"><span class="brand-mark" aria-hidden="true">A</span><span class="brand-name">${brandName}</span><span class="brand-host mono">bini59.dev</span></div><div class="spacer"></div>${langToggle(locale, options.currentUrl)}${themeToggle(locale)}${right}</header>`;
}

export function layout(options: {
  title: string;
  nonce: string;
  body: string;
  extraCss?: string;
  script?: string;
  locale?: Locale;
}): string {
  const locale = options.locale ?? 'ko';
  const nonceAttr = options.nonce ? ` nonce="${escapeHtml(options.nonce)}"` : '';
  const script = options.script ? `<script${nonceAttr}>${options.script}</script>` : '';
  return `<!doctype html><html lang="${locale}"><head><script${nonceAttr}>${THEME_BOOT_SCRIPT}</script>` +
    `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${escapeHtml(options.title)}</title>` +
    `<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable.min.css">` +
    `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>` +
    `<link href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet">` +
    `<style>${portalCss()}${options.extraCss ?? ''}</style></head><body>${options.body}${script}</body></html>`;
}
