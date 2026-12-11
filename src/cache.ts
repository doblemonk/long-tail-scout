// Tiny file cache for API responses: keeps the demo and repeated runs inside
// the public rate limit. Cache files live in .cache/ (gitignored).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface CacheEntry<T> {
  fetchedAt: string;
  data: T;
}

export class FileCache {
  private dir: string;
  private ttlSeconds: number;

  constructor(dir: string, ttlSeconds: number) {
    this.dir = dir;
    this.ttlSeconds = ttlSeconds;
  }

  get<T>(key: string): CacheEntry<T> | null {
    const path = join(this.dir, `${key}.json`);
    if (!existsSync(path)) return null;
    try {
      const entry = JSON.parse(readFileSync(path, "utf8")) as CacheEntry<T>;
      const ageMs = Date.now() - new Date(entry.fetchedAt).getTime();
      if (ageMs > this.ttlSeconds * 1000) return null;
      return entry;
    } catch {
      return null;
    }
  }

  set<T>(key: string, data: T): void {
    mkdirSync(this.dir, { recursive: true });
    const entry: CacheEntry<T> = { fetchedAt: new Date().toISOString(), data };
    writeFileSync(join(this.dir, `${key}.json`), JSON.stringify(entry));
  }
}
