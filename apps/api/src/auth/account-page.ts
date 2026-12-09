import type { Locale } from './i18n';
import {
  isBrandProvider,
  providerButton,
  providerButtonCss,
  providerMark,
  providerMarkCss,
  providerName,
} from './provider-brand';
import { describeDevice, describeOrigin, relativeTime } from './session-view';
import {
  LOGOUT_ICON,
  THEME_TOGGLE_SCRIPT,
  UPLOAD_ICON,
  avatar as avatarEl,
  escapeHtml,
  langToggle,
  layout,
  loginShell,
  loginShellCss,
  themeToggle,
  topbar,
} from './portal-ui';

export interface AccountMembershipView {
  clientId: string;
  clientName: string;
  themeColor: string | null;
  role: string;
  status: string;
  lastSeenAt: Date | string | null;
}

export interface AccountSessionView {
  id: string;
  current: boolean;
  lastSeenAt: number;
  ua: string;
  ip: string;
}

export interface AccountPageData {
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
  identities: Array<{ provider: string }>;
  profileCompleted: boolean;
  memberships: AccountMembershipView[];
  sessions: AccountSessionView[];
  authError?: string | null;
  notice?: string | null;
  clientId?: string | null;
  returnTo?: string | null;
}

const LINKABLE_PROVIDERS = ['google', 'kakao'] as const;

/** auth_error 는 쿼리스트링에서 오므로 화이트리스트로만 문구를 고른다. */
const AUTH_ERROR_MESSAGES: Record<Locale, Record<string, string>> = {
  ko: {
    identity_already_linked:
      '이 로그인 수단은 이미 다른 계정에 등록되어 있습니다. 두 계정을 하나로 합치려면 문의해주세요.',
    denied: '로그인 수단 연동이 취소되었습니다.',
  },
  en: {
    identity_already_linked:
      'This sign-in method is already linked to another account. Please contact us to merge the two accounts.',
    denied: 'Linking this sign-in method was canceled.',
  },
};

const NOTICE_MESSAGES: Record<Locale, Record<string, { tone: 'ok' | 'error'; text: string }>> = {
  ko: {
    profile_saved: { tone: 'ok', text: '변경사항이 저장되었습니다.' },
    avatar_saved: { tone: 'ok', text: '프로필 사진이 저장되었습니다.' },
    name_invalid: { tone: 'error', text: '이름은 2–40자로 입력해주세요.' },
    avatar_invalid: {
      tone: 'error',
      text: '사진을 저장할 수 없습니다. PNG·JPEG·WebP 5MB 이하인지 확인해주세요.',
    },
    avatar_failed: { tone: 'error', text: '사진을 저장할 수 없습니다. 잠시 후 다시 시도해주세요.' },
    profile_failed: { tone: 'error', text: '변경사항을 저장할 수 없습니다.' },
  },
  en: {
    profile_saved: { tone: 'ok', text: 'Changes saved.' },
    avatar_saved: { tone: 'ok', text: 'Profile photo saved.' },
    name_invalid: { tone: 'error', text: 'Name must be 2–40 characters.' },
    avatar_invalid: {
      tone: 'error',
      text: 'Could not save photo. Please check that it is PNG, JPEG, or WebP and 5MB or smaller.',
    },
    avatar_failed: { tone: 'error', text: 'Could not save photo. Please try again later.' },
    profile_failed: { tone: 'error', text: 'Could not save changes.' },
  },
};

const PROVIDER_HINTS: Record<Locale, Record<string, string>> = {
  ko: {
    google: 'Google 계정으로 로그인',
    kakao: '카카오 계정으로 로그인',
  },
  en: {
    google: 'Sign in with your Google account',
    kakao: 'Sign in with your Kakao account',
  },
};

interface AccountStrings {
  profile: {
    title: string;
    changePhotoTitle: string;
    choosePhoto: string;
    save: string;
    dropHint: string;
    nameLabel: string;
    emailLabel: string;
    noEmail: string;
    saveChanges: string;
    emailNote: string;
  };
  identities: {
    title: string;
    linked: string;
    link: string;
  };
  memberships: {
    title: string;
    empty: string;
    withdrawn: string;
    suspended: string;
    footerNote: string;
  };
  sessions: {
    title: string;
    empty: string;
    current: string;
    footerNote: string;
    logoutAll: string;
  };
  del: {
    title: string;
    description: string;
    openButton: string;
    dialogTitle: string;
    dialogDescription: string;
    bullets: string[];
    processing: string;
    csrfError: string;
    close: string;
    uncertainError: string;
    cancel: string;
    confirm: string;
    completeTitle: string;
    completeHeading: string;
    completeBody1: string;
    completeBody2: string;
  };
  portal: {
    pageTitle: string;
    heading: string;
    subtitle: string;
    logout: string;
  };
  onboarding: {
    pageTitle: string;
    verified: string;
    heading: string;
    subtitle: string;
    nameLabel: string;
    namePlaceholder: string;
    submit: string;
    footerNote: string;
  };
  accountLogin: {
    pageTitle: string;
    name: string;
    footerSummary: string;
    statusOk: string;
    notice: string;
  };
}

const COPY: Record<Locale, AccountStrings> = {
  ko: {
    profile: {
      title: '프로필',
      changePhotoTitle: '프로필 사진 변경',
      choosePhoto: '사진 선택',
      save: '저장',
      dropHint: '여기로 이미지를 끌어다 놓아도 됩니다. PNG로 저장, 최대 5MB.',
      nameLabel: '이름',
      emailLabel: '이메일',
      noEmail: '이메일 없음',
      saveChanges: '변경사항 저장',
      emailNote: '이메일은 로그인 수단에서 가져옵니다.',
    },
    identities: {
      title: '로그인 수단',
      linked: '연동됨',
      link: '연동하기',
    },
    memberships: {
      title: '연동된 앱',
      empty: '아직 연동된 앱이 없습니다.',
      withdrawn: '탈퇴',
      suspended: '이용 정지',
      footerNote: '회원 자격 변경은 각 서비스 운영자에게 문의하세요.',
    },
    sessions: {
      title: '활성 세션',
      empty: '표시할 세션이 없습니다.',
      current: '현재 세션',
      footerNote: '낯선 기기가 보이면 모두 로그아웃한 뒤 다시 로그인하세요.',
      logoutAll: '모든 기기에서 로그아웃',
    },
    del: {
      title: '전체 계정 탈퇴',
      description: '모든 bini59.dev 서비스에 사용하는 공통 계정을 삭제합니다.',
      openButton: '전체 계정 탈퇴',
      dialogTitle: '전체 계정을 탈퇴하시겠습니까?',
      dialogDescription: '최종 확인을 누르면 다음 작업이 진행됩니다.',
      bullets: [
        'bini59.dev 공통 계정, 연결된 로그인 정보와 모든 서비스의 회원 자격이 삭제됩니다.',
        '모든 기기에서 로그아웃됩니다.',
        '연동 서비스의 로컬 데이터는 각 서비스가 삭제 큐를 처리하면서 비동기적으로 정리됩니다.',
        'Notion 원본 등 외부 서비스의 원본 데이터는 삭제되지 않습니다.',
        '삭제된 계정 정보는 복구할 수 없습니다.',
      ],
      processing: '탈퇴 요청을 처리하고 있습니다.',
      csrfError: '보안 확인에 실패했습니다. 계정센터를 새로고침한 뒤 다시 시도해주세요.',
      close: '닫기',
      uncertainError:
        '탈퇴 결과를 확인할 수 없습니다. 세션 만료, 통신 또는 서버 오류일 수 있습니다. 다시 로그인하기 전에 서비스 운영자에게 탈퇴 결과를 문의해주세요.',
      cancel: '취소',
      confirm: '최종 탈퇴 확인',
      completeTitle: '전체 계정 탈퇴 완료 · bini59.dev',
      completeHeading: '전체 계정 탈퇴가 완료되었습니다',
      completeBody1:
        '공통 계정이 삭제되고 모든 기기에서 로그아웃되었습니다. 연동 서비스의 로컬 데이터는 각 서비스의 삭제 큐 처리에 따라 정리됩니다.',
      completeBody2: '외부 서비스의 원본 데이터는 삭제되지 않습니다.',
    },
    portal: {
      pageTitle: '계정 · bini59.dev',
      heading: '계정',
      subtitle: 'bini59.dev 서비스 전체에 적용되는 프로필과 로그인 정보입니다.',
      logout: '로그아웃',
    },
    onboarding: {
      pageTitle: '이름 등록 · bini59.dev',
      verified: '인증됨',
      heading: '이름을 등록해주세요',
      subtitle: '서비스에 표시될 이름입니다. 나중에 계정 화면에서 바꿀 수 있습니다.',
      nameLabel: '이름',
      namePlaceholder: '2–40자',
      submit: '시작하기',
      footerNote: '이름을 등록해야 서비스를 이용할 수 있습니다.',
    },
    accountLogin: {
      pageTitle: '계정 · bini59.dev',
      name: 'bini59.dev 계정',
      footerSummary: '계정 설정 · 로그인 수단 · 활성 세션',
      statusOk: '정상',
      notice: '계정 설정을 보려면 로그인하세요.',
    },
  },
  en: {
    profile: {
      title: 'Profile',
      changePhotoTitle: 'Change profile photo',
      choosePhoto: 'Choose photo',
      save: 'Save',
      dropHint: 'You can also drag and drop an image here. Saved as PNG, up to 5MB.',
      nameLabel: 'Name',
      emailLabel: 'Email',
      noEmail: 'No email',
      saveChanges: 'Save changes',
      emailNote: 'Email is provided by your sign-in method.',
    },
    identities: {
      title: 'Sign-in methods',
      linked: 'Linked',
      link: 'Link',
    },
    memberships: {
      title: 'Connected apps',
      empty: 'No connected apps yet.',
      withdrawn: 'Withdrawn',
      suspended: 'Suspended',
      footerNote: 'Contact each app administrator to change your membership.',
    },
    sessions: {
      title: 'Active sessions',
      empty: 'No active sessions.',
      current: 'Current session',
      footerNote: 'If you see an unfamiliar device, sign out of all devices and sign in again.',
      logoutAll: 'Sign out of all devices',
    },
    del: {
      title: 'Delete account',
      description: 'Delete your shared account used across all bini59.dev services.',
      openButton: 'Delete account',
      dialogTitle: 'Delete your account?',
      dialogDescription: 'Once confirmed, the following actions will take place:',
      bullets: [
        'Your bini59.dev account, linked sign-in methods, and memberships across all services will be deleted.',
        'You will be signed out of all devices.',
        'Local data in connected services will be cleaned up asynchronously as each service processes the deletion queue.',
        'Source data in external services (such as Notion) will not be deleted.',
        'Deleted account information cannot be recovered.',
      ],
      processing: 'Processing your account deletion request...',
      csrfError: 'Security verification failed. Please refresh the page and try again.',
      close: 'Close',
      uncertainError:
        'Could not verify the deletion result. This may be due to an expired session, network issue, or server error. Please contact the administrator before signing in again.',
      cancel: 'Cancel',
      confirm: 'Confirm account deletion',
      completeTitle: 'Account deleted · bini59.dev',
      completeHeading: 'Your account has been deleted',
      completeBody1:
        'Your shared account has been deleted and you have been signed out of all devices. Local data in connected services will be cleaned up as each service processes the deletion queue.',
      completeBody2: 'Source data in external services is not deleted.',
    },
    portal: {
      pageTitle: 'Account · bini59.dev',
      heading: 'Account',
      subtitle: 'Profile and sign-in information used across all bini59.dev services.',
      logout: 'Sign out',
    },
    onboarding: {
      pageTitle: 'Set your name · bini59.dev',
      verified: 'Verified',
      heading: 'Enter your name',
      subtitle: 'This name will be shown across services. You can change it later in your account settings.',
      nameLabel: 'Name',
      namePlaceholder: '2–40 characters',
      submit: 'Continue',
      footerNote: 'You need to set a name before using the service.',
    },
    accountLogin: {
      pageTitle: 'Account · bini59.dev',
      name: 'bini59.dev Account',
      footerSummary: 'Account settings · Sign-in methods · Active sessions',
      statusOk: 'OK',
      notice: 'Sign in to manage your account settings.',
    },
  },
};

function lookupMessage<T>(table: Record<string, T>, code: string | null | undefined): T | undefined {
  return code && Object.hasOwn(table, code) ? table[code] : undefined;
}

function noticeBanner(notice: string | null | undefined, locale: Locale): string {
  const entry = lookupMessage(NOTICE_MESSAGES[locale], notice);
  if (!entry) return '';
  return `<p class="alert alert--${entry.tone}" role="alert">${escapeHtml(entry.text)}</p>`;
}

function safeAvatarUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** theme_color 는 운영자 입력이라 인라인 style 에 넣기 전에 hex 만 남긴다. */
function safeThemeColor(value: string | null): string | null {
  if (!value) return null;
  return /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(value.trim()) ? value.trim() : null;
}

const AVATAR_DROP_CSS = `.drop{position:relative;display:grid;place-items:center;width:72px;height:72px;border-radius:50%;cursor:pointer;flex:none}
.drop .avatar{width:72px;height:72px;font-size:28px}
.drop-over{position:absolute;inset:0;display:none;place-items:center;border:2px dashed var(--accent);border-radius:50%;background:var(--accent-soft);color:var(--accent)}
.drop.is-over .drop-over{display:grid}
.profile{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.profile-actions{display:flex;gap:8px;flex-wrap:wrap}
.fields{display:grid;gap:12px;margin-top:16px}
.form-foot{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:14px}
.smark{width:22px;height:22px;border-radius:6px;display:grid;place-items:center;color:#fff;font-size:11.5px;font-weight:700;flex:none;background:var(--fg-3)}
@media (max-width:520px){.row-aside{font-size:11.5px}}`;

const AVATAR_SCRIPT = `(function(){var form=document.querySelector('[data-avatar-form]');if(!form)return;var zone=form.querySelector('[data-drop]');var input=form.querySelector('input[type=file]');
function done(notice){location.replace('/client?notice='+encodeURIComponent(notice));}
function send(file){if(!file)return;var data=new FormData();data.append('file',file);fetch(form.action,{method:'POST',body:data,credentials:'same-origin'}).then(function(r){if(r.ok){done('avatar_saved');return;}done(r.status>=400&&r.status<500?'avatar_invalid':'avatar_failed');}).catch(function(){done('avatar_failed');});}
form.addEventListener('submit',function(e){e.preventDefault();send(input&&input.files&&input.files[0]);});
if(input)input.addEventListener('change',function(){send(input.files&&input.files[0]);});
if(!zone)return;
['dragenter','dragover'].forEach(function(type){zone.addEventListener(type,function(e){e.preventDefault();zone.classList.add('is-over');});});
['dragleave','dragend'].forEach(function(type){zone.addEventListener(type,function(){zone.classList.remove('is-over');});});
zone.addEventListener('drop',function(e){e.preventDefault();zone.classList.remove('is-over');var files=e.dataTransfer&&e.dataTransfer.files;send(files&&files[0]);});})();`;

function profileCard(account: AccountPageData, csrfQuery: string, locale: Locale): string {
  const t = COPY[locale].profile;
  const avatarUrl = safeAvatarUrl(account.avatarUrl);
  const notice = noticeBanner(account.notice, locale);
  return `<section class="card"><div class="card-head">${t.title}</div><div class="card-body">
${notice ? `${notice}\n` : ''}<form class="profile" method="post" action="/account/avatar${csrfQuery}" enctype="multipart/form-data" data-avatar-form>
<label class="drop" data-drop title="${t.changePhotoTitle}">${avatarEl(avatarUrl, account.name, 72, locale)}<span class="drop-over">${UPLOAD_ICON}</span><input name="file" type="file" accept="image/png,image/jpeg,image/webp" hidden required></label>
<div><div class="profile-actions"><label class="btn btn--sm">${t.choosePhoto}<input name="file" type="file" accept="image/png,image/jpeg,image/webp" hidden></label><button class="btn btn--sm btn--primary" type="submit">${t.save}</button></div>
<p class="hint" style="margin-top:8px">${t.dropHint}</p></div>
</form>
<form method="post" action="/account/profile${csrfQuery}">
<div class="fields">
<div class="field"><label class="label" for="account-name">${t.nameLabel}</label><input class="input" id="account-name" name="name" value="${escapeHtml(account.name)}" required minlength="2" maxlength="40" autocomplete="name"></div>
<div class="field"><label class="label" for="account-email">${t.emailLabel}</label><input class="input mono" id="account-email" value="${escapeHtml(account.email || t.noEmail)}" readonly></div>
</div>
<div class="form-foot"><button class="btn btn--primary" type="submit">${t.saveChanges}</button><span class="note">${t.emailNote}</span></div>
</form>
</div></section>`;
}

function identitiesCard(account: AccountPageData, locale: Locale): string {
  const t = COPY[locale].identities;
  const linked = new Set(account.identities.map((identity) => identity.provider));
  const rows = LINKABLE_PROVIDERS.map((provider) => {
    const action = linked.has(provider)
      ? `<span class="badge badge--ok">${t.linked}</span>`
      : `<a class="btn btn--sm" href="/account/link/${provider}">${t.link}</a>`;
    return `<div class="row">${providerMark(provider)}<div class="row-main"><span class="row-title">${escapeHtml(providerName(provider, locale))}</span><span class="row-sub">${escapeHtml(PROVIDER_HINTS[locale][provider])}</span></div><div class="row-aside">${action}</div></div>`;
  }).join('');
  const message = lookupMessage(AUTH_ERROR_MESSAGES[locale], account.authError);
  const notice = message
    ? `<div class="card-body"><p class="alert alert--error" role="alert">${escapeHtml(message)}</p></div>`
    : '';
  return `<section class="card"><div class="card-head">${t.title}</div>${notice}<div class="rows">${rows}</div></section>`;
}

function membershipsCard(memberships: AccountMembershipView[], locale: Locale): string {
  const t = COPY[locale].memberships;
  const rows = memberships.length === 0
    ? `<div class="empty">${t.empty}</div>`
    : memberships.map((membership) => {
      const color = safeThemeColor(membership.themeColor);
      const style = color ? ` style="background:${color}"` : '';
      const initial = escapeHtml((membership.clientName || membership.clientId).slice(0, 1).toUpperCase());
      const role = membership.status === 'withdrawn' ? t.withdrawn : membership.status === 'suspended' ? t.suspended : escapeHtml(membership.role);
      return `<div class="row"><span class="smark"${style} aria-hidden="true">${initial}</span>` +
        `<div class="row-main"><span class="row-title">${escapeHtml(membership.clientName)}</span><span class="row-sub mono">${escapeHtml(membership.clientId)}</span></div>` +
        `<span class="badge">${role}</span>` +
        `<span class="row-aside">${escapeHtml(relativeTime(membership.lastSeenAt, undefined, locale))}</span></div>`;
    }).join('');
  return `<section class="card"><div class="card-head">${t.title}<span class="badge">${memberships.length}</span></div><div class="rows">${rows}</div>` +
    `<div class="card-foot"><span class="note">${t.footerNote}</span></div></section>`;
}

function sessionsCard(sessions: AccountSessionView[], csrfQuery: string, locale: Locale): string {
  const t = COPY[locale].sessions;
  const rows = sessions.length === 0
    ? `<div class="empty">${t.empty}</div>`
    : sessions.map((session) => {
      const label = session.current ? t.current : escapeHtml(relativeTime(session.lastSeenAt, undefined, locale));
      return `<div class="row"><span class="dot ${session.current ? 'dot--ok' : ''}" aria-hidden="true"></span>` +
        `<div class="row-main"><span class="row-title">${escapeHtml(describeDevice(session.ua, locale))}</span><span class="row-sub mono">${escapeHtml(describeOrigin(session.ip, locale))}</span></div>` +
        `<span class="row-aside">${label}</span></div>`;
    }).join('');
  return `<section class="card"><div class="card-head">${t.title}<span class="badge">${sessions.length}</span></div><div class="rows">${rows}</div>` +
    `<div class="card-foot"><span class="note">${t.footerNote}</span><span class="spacer"></span>` +
    `<form method="post" action="/logout/all${csrfQuery}"><button class="btn btn--danger" type="submit">${t.logoutAll}</button></form></div></section>`;
}

const DELETE_CSS = `.delete-dialog{width:min(520px,calc(100% - 32px));max-height:calc(100% - 32px);overflow:auto;border:1px solid var(--border);border-radius:12px;background:var(--panel);color:var(--fg);padding:24px}
.delete-dialog::backdrop{background:rgba(0,0,0,.6)}
.delete-dialog h2{margin:0 0 12px}.delete-dialog ul{padding-left:22px;line-height:1.6}.delete-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:20px}
.delete-actions .btn:disabled{opacity:.5;cursor:default}
.delete-complete{padding:24px}.delete-complete h1{margin-top:0}`;

const DELETE_SCRIPT = `(function(){
  var open = document.querySelector('[data-delete-open]');
  var dialog = document.querySelector('[data-delete-dialog]');
  if (!open || !dialog || !dialog.showModal) return;
  var cancel = dialog.querySelector('[data-delete-cancel]');
  var confirm = dialog.querySelector('[data-delete-confirm]');
  var progress = dialog.querySelector('[data-delete-progress]');
  var error = dialog.querySelector('[data-delete-error]');
  var busy = false;

  open.addEventListener('click', function(){
    dialog.showModal();
    (error.hidden ? cancel : error).focus();
  });
  dialog.addEventListener('cancel', function(event){
    if (busy) event.preventDefault();
  });
  dialog.addEventListener('close', function(){ open.focus(); });
  cancel.addEventListener('click', function(){ if (!busy) dialog.close(); });

  confirm.addEventListener('click', async function(){
    if (confirm.disabled) return;
    busy = true;
    confirm.disabled = true;
    cancel.disabled = true;
    progress.textContent = dialog.getAttribute('data-msg-processing') || '';
    progress.focus();
    var controller = new AbortController();
    var timeout = setTimeout(function(){ controller.abort(); }, 30000);

    try {
      var response = await fetch('/account/delete', {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'error',
        headers: { 'x-csrf-token': dialog.getAttribute('data-csrf') },
        signal: controller.signal
      });
      if (response.status === 403) {
        error.textContent = dialog.getAttribute('data-msg-csrf-error') || error.textContent;
      }
      if (response.status !== 204) throw new Error('uncertain');
    } catch {
      cancel.textContent = dialog.getAttribute('data-msg-close') || cancel.textContent;
      error.hidden = false;
    } finally {
      clearTimeout(timeout);
      busy = false;
      cancel.disabled = false;
      progress.textContent = '';
    }

    if (!error.hidden) {
      error.focus();
      return;
    }

    dialog.close();
    var topbar = document.querySelector('.topbar');
    if (topbar) topbar.remove();
    var main = document.querySelector('main');
    main.replaceChildren(document.querySelector('[data-delete-complete]').content.cloneNode(true));
    document.title = dialog.getAttribute('data-title-complete') || document.title;
    main.querySelector('h1').focus();
  });
})();`;

function deleteCard(csrf: string, locale: Locale): string {
  const t = COPY[locale].del;
  const bullets = t.bullets.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
  return `<section class="card"><div class="card-head">${t.title}</div><div class="card-body"><p>${t.description}</p><button class="btn btn--danger" type="button" data-delete-open>${t.openButton}</button></div></section>
<dialog class="delete-dialog" data-delete-dialog data-csrf="${escapeHtml(csrf)}" data-msg-processing="${escapeHtml(t.processing)}" data-msg-csrf-error="${escapeHtml(t.csrfError)}" data-msg-close="${escapeHtml(t.close)}" data-title-complete="${escapeHtml(t.completeTitle)}" aria-labelledby="delete-title" aria-describedby="delete-description">
<h2 id="delete-title">${t.dialogTitle}</h2><p id="delete-description">${t.dialogDescription}</p>
<ul>${bullets}</ul>
<p role="status" tabindex="-1" data-delete-progress></p>
<p class="alert alert--error" role="alert" tabindex="-1" data-delete-error hidden>${t.uncertainError}</p>
<div class="delete-actions"><button class="btn" type="button" data-delete-cancel>${t.cancel}</button><button class="btn btn--danger" type="button" data-delete-confirm>${t.confirm}</button></div></dialog>
<template data-delete-complete><section class="card delete-complete">
<h1 tabindex="-1">${t.completeHeading}</h1>
<p>${t.completeBody1}</p>
<p>${t.completeBody2}</p>
</section></template>`;
}

export function renderAccountPage(
  account: AccountPageData,
  csrf: string,
  nonce = '',
  locale: Locale = 'ko',
  currentUrl = '',
): string {
  const csrfQuery = `?csrf=${encodeURIComponent(csrf)}`;
  if (!account.profileCompleted) return renderOnboardingPage(account, csrf, nonce, locale, currentUrl);

  const t = COPY[locale].portal;
  const body = `${topbar({ signedIn: true, avatarUrl: safeAvatarUrl(account.avatarUrl), name: account.name, locale, currentUrl })}
<main class="page">
<div class="page-head"><h1>${t.heading}</h1><p>${t.subtitle}</p></div>
<div class="stack">${profileCard(account, csrfQuery, locale)}${identitiesCard(account, locale)}${membershipsCard(account.memberships, locale)}${sessionsCard(account.sessions, csrfQuery, locale)}${deleteCard(csrf, locale)}</div>
<footer class="page-foot"><span class="mono">auth.bini59.dev</span><span class="spacer"></span>
<form method="post" action="/logout${csrfQuery}"><button class="btn btn--ghost btn--sm" type="submit">${LOGOUT_ICON}${t.logout}</button></form></footer>
</main>`;

  return layout({
    title: t.pageTitle,
    nonce,
    body,
    extraCss: `${providerMarkCss()}${AVATAR_DROP_CSS}${DELETE_CSS}`,
    script: `${AVATAR_SCRIPT}${DELETE_SCRIPT}${THEME_TOGGLE_SCRIPT}`,
    locale,
  });
}

export function renderOnboardingPage(
  account: AccountPageData,
  csrf: string,
  nonce = '',
  locale: Locale = 'ko',
  currentUrl = '',
): string {
  const t = COPY[locale].onboarding;
  const noEmail = COPY[locale].profile.noEmail;
  const csrfQuery = `?csrf=${encodeURIComponent(csrf)}`;
  const provider = account.identities[0]?.provider ?? '';
  const summary = isBrandProvider(provider)
    ? `<div style="display:flex;align-items:center;gap:9px;padding:10px 12px;border:1px solid var(--border);border-radius:9px;background:var(--panel-2);margin:0 0 16px">${providerMark(provider)}<span class="mono" style="font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(account.email || noEmail)}</span><span class="spacer"></span><span class="badge badge--ok">${t.verified}</span></div>`
    : '';

  const returnFields = account.clientId && account.returnTo
    ? `<input type="hidden" name="client_id" value="${escapeHtml(account.clientId)}">` +
      `<input type="hidden" name="return_to" value="${escapeHtml(account.returnTo)}">`
    : '';

  const body = `<main class="centered"><div class="solo" style="max-width:400px">
<div class="solo-card" style="padding:26px">
<h1>${t.heading}</h1>
<p style="margin-bottom:22px">${t.subtitle}</p>
${summary}${noticeBanner(account.notice, locale)}
<form method="post" action="/account/profile${csrfQuery}">
${returnFields}
<div class="field"><label class="label" for="onboarding-name">${t.nameLabel}</label>
<input class="input" id="onboarding-name" name="name" placeholder="${t.namePlaceholder}" required minlength="2" maxlength="40" autocomplete="name" autofocus style="height:34px"></div>
<button class="btn btn--primary btn--block" type="submit" style="height:36px;margin-top:14px">${t.submit}</button>
</form>
<div class="solo-foot"><span class="dot dot--warn" aria-hidden="true"></span><span>${t.footerNote}</span></div>
</div>
<div style="margin-top:16px">${deleteCard(csrf, locale)}</div>
<div style="display:flex;justify-content:center;gap:8px;margin-top:16px">${langToggle(locale, currentUrl)}${themeToggle(locale)}</div>
</div></main>`;

  return layout({
    title: t.pageTitle,
    nonce,
    body,
    extraCss: `${providerMarkCss()}${DELETE_CSS}`,
    script: `${DELETE_SCRIPT}${THEME_TOGGLE_SCRIPT}`,
    locale,
  });
}

export function renderAccountLoginPage(
  nonce = '',
  locale: Locale = 'ko',
  currentUrl = '',
): string {
  const t = COPY[locale].accountLogin;
  const body = loginShell({
    mark: `<span class="lmark lmark--brand" aria-hidden="true">A</span>`,
    name: t.name,
    host: 'auth.bini59.dev',
    footer: `<span>${t.footerSummary}</span>` +
      `<span class="lrow"><span class="dot dot--ok" aria-hidden="true"></span><span class="mono">${t.statusOk}</span></span>`,
    notice: t.notice,
    buttons:
      providerButton('google', '/client/login/google', { locale }) +
      providerButton('kakao', '/client/login/kakao', { locale }),
    locale,
    currentUrl,
  });

  return layout({
    title: t.pageTitle,
    nonce,
    body,
    extraCss: `${providerButtonCss()}${loginShellCss()}`,
    script: THEME_TOGGLE_SCRIPT,
    locale,
  });
}
