import { Request, Response, NextFunction } from 'express';
import mongoose, { Schema, model } from 'mongoose';
import axios from 'axios';
import { ENV } from '../config/env';

// ============================================================================
// MongoDB TTL Models for Distributed Rate Limiting & Locks across Serverless Instances
// (Used automatically whenever Upstash Redis env vars are not configured)
// ============================================================================

const RateLimitSchema = new Schema({
  key: { type: String, required: true, unique: true, index: true },
  count: { type: Number, default: 1 },
  expiresAt: { type: Date, required: true },
});
RateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const DistributedLockSchema = new Schema({
  lockKey: { type: String, required: true, unique: true, index: true },
  owner: { type: String, required: true },
  expiresAt: { type: Date, required: true },
});
DistributedLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const RateLimitModel =
  mongoose.models.RateLimit || model('RateLimit', RateLimitSchema);
const DistributedLockModel =
  mongoose.models.DistributedLock || model('DistributedLock', DistributedLockSchema);

const hasUpstashRedis = (): boolean =>
  Boolean(ENV.UPSTASH_REDIS_REST_URL && ENV.UPSTASH_REDIS_REST_TOKEN);

const upstashPipeline = async (commands: Array<Array<string | number>>) => {
  const res = await axios.post(
    `${ENV.UPSTASH_REDIS_REST_URL.replace(/\/+$/, '')}/pipeline`,
    commands,
    {
      headers: {
        Authorization: `Bearer ${ENV.UPSTASH_REDIS_REST_TOKEN}`,
        'Content-Type': 'application/json',
      },
      timeout: 4000,
    }
  );
  return res.data;
};

/**
 * Distributed Atomic Lock across all Vercel Serverless instances.
 * Uses Upstash Redis (SET NX EX) when configured, otherwise MongoDB unique index + TTL.
 */
export const acquireDistributedLock = async (
  lockKey: string,
  ttlSeconds: number = 15
): Promise<boolean> => {
  if (hasUpstashRedis()) {
    try {
      const res = await upstashPipeline([
        ['SET', `lock:${lockKey}`, '1', 'NX', 'EX', ttlSeconds],
      ]);
      return res?.[0]?.result === 'OK';
    } catch (err: any) {
      console.warn('[Upstash Lock Fallback to MongoDB]:', err?.message);
    }
  }

  try {
    const now = new Date();
    // Clean expired lock if MongoDB TTL monitor hasn't purged it yet
    await DistributedLockModel.deleteOne({ lockKey, expiresAt: { $lte: now } }).catch(() => {});
    await DistributedLockModel.create({
      lockKey,
      owner: `${process.pid}_${Date.now()}`,
      expiresAt: new Date(now.getTime() + ttlSeconds * 1000),
    });
    return true;
  } catch (err: any) {
    // E11000 duplicate key means another serverless instance already holds the active lock
    if (err?.code === 11000) {
      return false;
    }
    throw err;
  }
};

export const releaseDistributedLock = async (lockKey: string): Promise<void> => {
  if (hasUpstashRedis()) {
    try {
      await upstashPipeline([['DEL', `lock:${lockKey}`]]);
      return;
    } catch {
      // Fallback to MongoDB cleanup
    }
  }
  await DistributedLockModel.deleteOne({ lockKey }).catch(() => {});
};

/**
 * Distributed Fixed-Window Rate Limiter Middleware (Upstash Redis or MongoDB Atlas TTL).
 * Protects sensitive payment endpoints across all parallel Vercel serverless instances.
 */
export const createDistributedRateLimiter = (options: {
  prefix: string;
  windowSeconds: number;
  maxRequests: number;
  message?: string;
}) => {
  const { prefix, windowSeconds, maxRequests, message } = options;

  return async (req: any, res: Response, next: NextFunction): Promise<void> => {
    try {
      const forwardedFor = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      const ip = forwardedFor || req.ip || 'unknown';
      const actorId = req.customer?._id?.toString() || req.admin?._id?.toString() || 'anon';
      const windowBucket = Math.floor(Date.now() / (windowSeconds * 1000));
      const rateKey = `rl:${prefix}:${actorId}:${ip}:${windowBucket}`;

      let currentCount = 1;

      if (hasUpstashRedis()) {
        try {
          const data = await upstashPipeline([
            ['INCR', rateKey],
            ['EXPIRE', rateKey, windowSeconds],
          ]);
          currentCount = Number(data?.[0]?.result || 1);
        } catch (err: any) {
          console.warn('[Upstash RateLimit Fallback to MongoDB]:', err?.message);
          const doc = await RateLimitModel.findOneAndUpdate(
            { key: rateKey },
            {
              $inc: { count: 1 },
              $setOnInsert: { expiresAt: new Date(Date.now() + (windowSeconds + 5) * 1000) },
            },
            { upsert: true, new: true }
          );
          currentCount = doc.count;
        }
      } else {
        const doc = await RateLimitModel.findOneAndUpdate(
          { key: rateKey },
          {
            $inc: { count: 1 },
            $setOnInsert: { expiresAt: new Date(Date.now() + (windowSeconds + 5) * 1000) },
          },
          { upsert: true, new: true }
        );
        currentCount = doc.count;
      }

      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - currentCount)));

      if (currentCount > maxRequests) {
        res.status(429).json({
          success: false,
          message:
            message ||
            'Too many payment requests. Please wait a moment before trying again.',
        });
        return;
      }

      next();
    } catch (err) {
      // Fail open on transient rate-limit store hiccup rather than breaking legitimate checkout
      next();
    }
  };
};
