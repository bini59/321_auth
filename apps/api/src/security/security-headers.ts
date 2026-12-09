import type { INestApplication } from '@nestjs/common';
import helmet from 'helmet';
import { randomBytes } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { ENV } from '../config/env';

export function installSecurityHeaders(app: INestApplication): void {
  // 서버 렌더링 페이지의 테마 부트 스크립트는 인라인이라 요청별 nonce 가 필요하다.
  // 'unsafe-inline' 을 열지 않고 이 nonce 만 script-src 에 추가한다.
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.locals.cspNonce = randomBytes(16).toString('base64');
    next();
  });
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        imgSrc: ["'self'", 'data:', ENV.staticOrigin],
        scriptSrc: ["'self'", (_req, res) => `'nonce-${(res as Response).locals.cspNonce}'`],
      },
    },
    // helmet 기본값 no-referrer 는 Chrome 이 같은 출처 <form method="post"> 에도 Origin: null 을 보내게 해
    // CsrfGuard 의 cross-origin 검사에서 403 이 발생한다. same-origin 으로 두면 같은 출처 폼 제출은
    // 정상 Origin 을 유지하고, 외부 도메인 이동 시에는 Referer 를 보내지 않아 ?csrf=... 쿼리가 유출되지 않는다.
    referrerPolicy: { policy: 'same-origin' },
  }));
}

/** 온보딩 폼 제출 후 검증된 외부 앱(return_to)으로 302 이동할 때 Chrome/Safari의 form-action 'self' 차단을 피한다. */
export function allowFormActionOrigin(res: Response, origin: string): void {
  const header = res.getHeader('content-security-policy');
  if (typeof header !== 'string') return;
  const updated = header.replace(/form-action\s+'self'/, `form-action 'self' ${origin}`);
  if (updated !== header) res.setHeader('content-security-policy', updated);
}
