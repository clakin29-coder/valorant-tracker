import type { RateLimitSnapshot } from '@valtracker/shared';
import { ProviderError } from './MatchDataProvider.js';

export interface QueueHttpResponse {
  status: number;
  headers: Headers;
  text(): Promise<string>;
  json(): Promise<unknown>;
}

export interface RateLimitedQueueOptions {
  /** Minimum delay between consecutive requests in ms (default: 400ms) */
  minSpacingMs?: number;
  /** Pause proactively when X-RateLimit-Remaining drops to or below this value (default: 2) */
  lowRemainingBuffer?: number;
  /** Maximum retries on HTTP 429 (default: 3) */
  maxRetries429?: number;
  /** Base backoff in ms when 429 has no Retry-After/Reset header (default: 2000ms) */
  baseBackoffMs?: number;
  /** Maximum wait before failing fast on 429 (default: 65000ms) */
  maxWaitMs?: number;
  /** Injectable sleep function for deterministic unit tests */
  sleep?: (ms: number) => Promise<void>;
  /** Injectable clock function for deterministic unit tests */
  now?: () => number;
  /** Injectable random function [0, 1) for jitter */
  random?: () => number;
}

interface QueueJob<T> {
  task: () => Promise<QueueHttpResponse>;
  onSuccess: (res: QueueHttpResponse) => Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

function parseOptionalInt(value: string | null): number | null {
  if (value === null || value.trim() === '') {
    return null;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Zentrale Request-Queue für HenrikDev API v4:
 * - Serialisiert ausgehende Requests (Concurrency = 1)
 * - Liest nach jeder Antwort X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset & X-Cache-Status
 * - Berücksichtigt v4-Regel: Cache-Misses kosten zusätzliche Riot-Background-Punkte
 * - Pausiert proaktiv, wenn das Budget niedrig ist
 * - Behandelt HTTP 429 mit Retry-After / X-RateLimit-Reset + exponentiellem Backoff & Jitter
 */
export class RateLimitedQueue {
  private readonly minSpacingMs: number;
  private readonly lowRemainingBuffer: number;
  private readonly maxRetries429: number;
  private readonly baseBackoffMs: number;
  private readonly maxWaitMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly random: () => number;

  private readonly queue: Array<QueueJob<unknown>> = [];
  private processing = false;
  private lastRequestAt = 0;

  private limit: number | null = 30;
  private remaining: number | null = null;
  private resetAtMs: number | null = null;
  private pausedUntilMs: number | null = null;
  private lastCacheStatus: string | null = null;
  private totalRequestsMade = 0;

  constructor(options: RateLimitedQueueOptions = {}) {
    this.minSpacingMs = options.minSpacingMs ?? 400;
    this.lowRemainingBuffer = options.lowRemainingBuffer ?? 2;
    this.maxRetries429 = options.maxRetries429 ?? 3;
    this.baseBackoffMs = options.baseBackoffMs ?? 2000;
    this.maxWaitMs = options.maxWaitMs ?? 65_000;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = options.now ?? (() => Date.now());
    this.random = options.random ?? (() => Math.random());
  }

  public enqueue<T>(
    task: () => Promise<QueueHttpResponse>,
    onSuccess: (res: QueueHttpResponse) => Promise<T>,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        task,
        onSuccess: onSuccess as (res: QueueHttpResponse) => Promise<unknown>,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      void this.drain();
    });
  }

  public getSnapshot(): RateLimitSnapshot {
    const currentNow = this.now();
    const isPaused = this.pausedUntilMs !== null && this.pausedUntilMs > currentNow;
    const retryAfterSeconds = isPaused && this.pausedUntilMs !== null
      ? Math.max(1, Math.ceil((this.pausedUntilMs - currentNow) / 1000))
      : null;

    return {
      limit: this.limit,
      remaining: this.remaining,
      resetAt: this.resetAtMs !== null ? new Date(this.resetAtMs).toISOString() : null,
      retryAfterSeconds,
      queueLength: this.queue.length,
      isPaused,
      lastCacheStatus: this.lastCacheStatus,
      totalRequestsMade: this.totalRequestsMade,
    };
  }

  private updateHeaders(headers: Headers): { retryAfterSec: number | null; resetSec: number | null } {
    const currentNow = this.now();
    const limit = parseOptionalInt(headers.get('x-ratelimit-limit'));
    const remaining = parseOptionalInt(headers.get('x-ratelimit-remaining'));
    const resetSec = parseOptionalInt(headers.get('x-ratelimit-reset'));
    const retryAfterSec = parseOptionalInt(headers.get('retry-after'));
    const cacheStatus = headers.get('x-cache-status');

    if (limit !== null) {
      this.limit = limit;
    }
    if (remaining !== null) {
      this.remaining = remaining;
    }
    if (resetSec !== null && resetSec >= 0) {
      this.resetAtMs = currentNow + resetSec * 1000;
    }
    if (cacheStatus !== null) {
      this.lastCacheStatus = cacheStatus;
    }

    // Proaktive Pause, wenn Restbudget kritisch niedrig ist
    if (this.remaining !== null && this.remaining <= this.lowRemainingBuffer) {
      const waitSec = retryAfterSec ?? resetSec ?? 15;
      const until = currentNow + Math.max(1, waitSec) * 1000;
      this.pausedUntilMs = this.pausedUntilMs === null ? until : Math.max(this.pausedUntilMs, until);
    }

    return { retryAfterSec, resetSec };
  }

  private async waitBeforeNextRequest(): Promise<void> {
    const currentNow = this.now();

    if (this.pausedUntilMs !== null && this.pausedUntilMs > currentNow) {
      const pauseWait = this.pausedUntilMs - currentNow;
      await this.sleep(pauseWait);
      this.pausedUntilMs = null;
    }

    if (this.lastRequestAt > 0 && this.minSpacingMs > 0) {
      const elapsed = this.now() - this.lastRequestAt;
      if (elapsed < this.minSpacingMs) {
        await this.sleep(this.minSpacingMs - elapsed);
      }
    }
  }

  private async executeWithBackoff<T>(job: QueueJob<T>): Promise<T> {
    let attempt = 0;

    while (true) {
      await this.waitBeforeNextRequest();
      this.lastRequestAt = this.now();
      this.totalRequestsMade += 1;

      let response: QueueHttpResponse;
      try {
        response = await job.task();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown network error';
        throw new ProviderError('NETWORK_ERROR', `Network error during API request: ${message}`, 503);
      }

      const { retryAfterSec, resetSec } = this.updateHeaders(response.headers);

      if (response.status === 429) {
        const headerWaitSec = retryAfterSec ?? resetSec;
        const jitterMs = Math.floor(this.random() * 500);
        const exponentialMs = this.baseBackoffMs * Math.pow(2, attempt) + jitterMs;
        const waitMs =
          headerWaitSec !== null && headerWaitSec > 0
            ? headerWaitSec * 1000 + jitterMs
            : exponentialMs;

        const retrySec = Math.max(1, Math.ceil(waitMs / 1000));
        this.pausedUntilMs = this.now() + waitMs;

        if (attempt >= this.maxRetries429 || waitMs > this.maxWaitMs) {
          throw new ProviderError(
            'RATE_LIMITED',
            `API rate limit reached. Please try again in ~${retrySec} seconds.`,
            429,
            retrySec,
          );
        }

        attempt += 1;
        await this.sleep(waitMs);
        this.pausedUntilMs = null;
        continue;
      }

      return await job.onSuccess(response);
    }
  }

  private async drain(): Promise<void> {
    if (this.processing) {
      return;
    }
    this.processing = true;
    try {
      while (this.queue.length > 0) {
        const job = this.queue.shift();
        if (!job) {
          continue;
        }
        try {
          const result = await this.executeWithBackoff(job);
          job.resolve(result);
        } catch (error) {
          job.reject(error);
        }
      }
    } finally {
      this.processing = false;
    }
  }
}
