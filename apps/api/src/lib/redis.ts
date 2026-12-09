import Redis from 'ioredis';
import { getEnv } from '../config';

const globalForRedis = globalThis as unknown as {
  redis: Redis | undefined;
};

export const redis = globalForRedis.redis ?? new Redis(getEnv().REDIS_URL, {
  maxRetriesPerRequest: null,
  retryStrategy: (times) => Math.min(times * 50, 2000),
  enableReadyCheck: true,

});

redis.on('error', (err) => {
  console.error('Redis connection error:', err);
});

redis.on('connect', () => {
  console.log('Redis connected');
});

if (getEnv().NODE_ENV !== 'production') globalForRedis.redis = redis;

export default redis;

