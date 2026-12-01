import { type CanActivate, type ExecutionContext, HttpStatus, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Env } from '../../config/env.js';
import { AppException } from '../app-exception.js';
import { RateLimitStorage } from './rate-limit.storage.js';

export const RATE_LIMIT_KEY = 'eatsmine:rate-limit';
export type RateLimitOptions = { limit: number; ttlMs: number };

/** web 서버의 내부 호출 헤더. 값이 INTERNAL_API_SECRET과 같으면 요청 제한을 느슨하게 적용한다 */
export const INTERNAL_HEADER = 'x-eatsmine-internal';
/** 내부 호출의 요청 제한 배수 (예: 1분 30회 → 600회) */
export const INTERNAL_LIMIT_MULTIPLIER = 20;

const sha256 = (value: string) => createHash('sha256').update(value).digest();

/** 비밀 값 비교. 길이와 상관없이 해시끼리 비교해 시간 차로 값을 알아낼 수 없게 한다 */
export function isInternalRequest(req: Pick<Request, 'headers'>, secret: string | undefined): boolean {
  if (!secret) return false;
  const header = req.headers[INTERNAL_HEADER];
  const value = Array.isArray(header) ? header[0] : header;
  if (!value) return false;
  return timingSafeEqual(sha256(value), sha256(secret));
}

/**
 * @RateLimit(limit, ttlMs)이 붙은 라우트를 사용자 IP 기준으로 제한한다.
 * (@nestjs/throttler는 CommonJS라 Vercel에서 ESM 전용 Nest 12를 require하다 실패해서 직접 구현)
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly internalSecret: string | undefined;

  constructor(
    private readonly reflector: Reflector,
    private readonly storage: RateLimitStorage,
    @Optional() config?: ConfigService<Env, true>,
  ) {
    this.internalSecret = config?.get('INTERNAL_API_SECRET', { infer: true });
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<RateLimitOptions | undefined>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!options) return true;

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    // web 서버의 내부 호출은 IP 대신 한 묶음으로 세고, 제한을 배수만큼 느슨하게 적용한다
    const internal = isInternalRequest(req, this.internalSecret);
    const who = internal ? 'internal' : clientIp(req);
    const limit = internal ? options.limit * INTERNAL_LIMIT_MULTIPLIER : options.limit;
    // 라우트별·IP별 키. IP는 해시해서 저장한다 (DB에 원문 IP를 남기지 않음)
    const key = createHash('sha256')
      .update(`${context.getClass().name}.${context.getHandler().name}:${who}`)
      .digest('hex');

    const record = await this.storage.increment(key, options.ttlMs, limit, options.ttlMs);
    if (record.isBlocked) {
      http.getResponse<Response>().setHeader('Retry-After', String(record.timeToBlockExpire));
      throw new AppException('RATE_LIMITED', '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}

/**
 * 사용자 IP. Vercel은 실제 사용자 IP를 x-vercel-forwarded-for / x-real-ip 헤더로 넘기고, 이 헤더는 Vercel이 덮어써서 위조할 수 없다.
 * (Vercel 밖에서 운영하면 이 헤더는 위조 가능하므로 그 환경의 신뢰 가능한 헤더로 바꿔야 한다.)
 */
export function clientIp(req: Pick<Request, 'headers' | 'ip'>): string {
  const forwarded = req.headers['x-vercel-forwarded-for'] ?? req.headers['x-real-ip'];
  const value = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return value?.split(',')[0]?.trim() || req.ip || 'unknown';
}
