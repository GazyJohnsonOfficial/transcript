import type { NextFunction, Request, Response } from "express";

interface RateLimitOptions {
  windowMs: number;
  max: number;
  key?: (req: Request) => string;
}

export function rateLimit({ windowMs, max, key }: RateLimitOptions) {
  const hits = new Map<string, { count: number; reset: number }>();
  const keyFor = key ?? ((req: Request) => req.ip ?? "unknown");

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (hits.size > 10_000) {
      for (const [k, v] of hits) {
        if (v.reset <= now) hits.delete(k);
      }
    }
    const bucketKey = keyFor(req);
    let bucket = hits.get(bucketKey);
    if (!bucket || bucket.reset <= now) {
      bucket = { count: 0, reset: now + windowMs };
      hits.set(bucketKey, bucket);
    }
    bucket.count += 1;
    if (bucket.count > max) {
      res.setHeader("Retry-After", String(Math.ceil((bucket.reset - now) / 1000)));
      res.status(429).json({ error: "Too many requests. Please try again later." });
      return;
    }
    next();
  };
}
