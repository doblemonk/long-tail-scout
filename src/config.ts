// Configuration comes from environment variables only.
// A key is NEVER logged or printed; only whether one is configured.
import { existsSync, readFileSync } from "node:fs";

export interface ScoutConfig {
  /** CoinGecko API key, if provided. Undefined = public API (low rate limit). */
  apiKey: string | undefined;
  /** API base URL. Public: https://api.coingecko.com/api/v3 */
  baseUrl: string;
  /** Header name for the key. Pro base -> x-cg-pro-api-key, else x-cg-demo-api-key. */
  apiHeader: string;
  timeoutMs: number;
  cacheDir: string;
  cacheTtlSeconds: number;
}

export const DEFAULT_BASE_URL = "https://api.coingecko.com/api/v3";
export const PRO_BASE_URL = "https://pro-api.coingecko.com/api/v3";

/** The Analyst key emailed to registered Long Tail builders is a Pro-plan key. */
export function headerForBaseUrl(baseUrl: string): string {
  return baseUrl.includes("pro-api.coingecko.com")
    ? "x-cg-pro-api-key"
    : "x-cg-demo-api-key";
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ScoutConfig {
  const baseUrl = (env.COINGECKO_API_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/$/, "");
  const apiKey = env.COINGECKO_API_KEY?.trim() || undefined;
  return {
    apiKey,
    baseUrl,
    apiHeader: headerForBaseUrl(baseUrl),
    timeoutMs: Number(env.COINGECKO_TIMEOUT_MS ?? 15000) || 15000,
    cacheDir: env.SCOUT_CACHE_DIR ?? ".cache",
    cacheTtlSeconds: Number(env.SCOUT_CACHE_TTL_S ?? 600) || 600,
  };
}

/** Human-readable config summary. Never includes the key value. */
export function describeConfig(cfg: ScoutConfig): string {
  if (cfg.apiKey) return `keyed (${cfg.apiHeader}) @ ${cfg.baseUrl}`;
  return `public, no key @ ${cfg.baseUrl}`;
}

/** Minimal .env loader (no dependency). Existing env vars win over .env. */
export function loadDotEnv(path = ".env"): void {
  if (!existsSync(path)) return;
  for (const rawLine of readFileSync(path, "utf8").split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const value = line
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (key && !(key in process.env)) process.env[key] = value;
  }
}
