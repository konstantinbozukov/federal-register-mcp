export interface RateLimitBinding {
  limit(options: { key: string; delta?: number }): Promise<{ success: boolean }>;
}

export interface Env {
  RATE_LIMITER?: RateLimitBinding;
  RATE_LIMIT_PER_MINUTE?: string;
}