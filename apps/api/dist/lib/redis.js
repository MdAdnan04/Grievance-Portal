"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.redis = void 0;
const ioredis_1 = __importDefault(require("ioredis"));
const config_1 = require("../config");
const globalForRedis = globalThis;
exports.redis = globalForRedis.redis ?? new ioredis_1.default((0, config_1.getEnv)().REDIS_URL, {
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 50, 2000),
    enableReadyCheck: true,
    lazyConnect: true,
});
exports.redis.on('error', (err) => {
    console.error('Redis connection error:', err);
});
exports.redis.on('connect', () => {
    console.log('Redis connected');
});
if ((0, config_1.getEnv)().NODE_ENV !== 'production')
    globalForRedis.redis = exports.redis;
exports.default = exports.redis;
//# sourceMappingURL=redis.js.map