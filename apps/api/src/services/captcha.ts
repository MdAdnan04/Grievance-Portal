import { v4 as uuidv4 } from 'uuid';
import redis from '../lib/redis';

const CAPTCHA_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CAPTCHA_TTL_SECONDS = 300;
const REG_TTL_SECONDS = 900;

// Fallback store when Redis is unavailable in local dev
const memoryStore = new Map<string, { value: string; expiresAt: number }>();

async function setWithTtl(key: string, value: string, ttlSeconds: number): Promise<void> {
  try {
    if (redis.status === 'ready') {
      await redis.set(key, value, 'EX', ttlSeconds);
      return;
    }
  } catch {
    // Fallback to memory store
  }
  memoryStore.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

async function getAndDelete(key: string): Promise<string | null> {
  try {
    if (redis.status === 'ready') {
      const val = await redis.get(key);
      if (val !== null) await redis.del(key);
      return val;
    }
  } catch {
    // Fallback to memory store
  }
  const entry = memoryStore.get(key);
  memoryStore.delete(key);
  if (!entry || entry.expiresAt < Date.now()) return null;
  return entry.value;
}

function buildCaptchaSvg(code: string): string {
  const width = 180;
  const height = 56;
  const lines = Array.from({ length: 4 }, (_, idx) => {
    const y1 = 10 + ((idx * 13) % 40);
    const y2 = 46 - ((idx * 11) % 36);
    return `<line x1="0" y1="${y1}" x2="${width}" y2="${y2}" stroke="#94a3b8" stroke-width="1.5" opacity="0.6" />`;
  }).join('');

  const chars = code
    .split('')
    .map((ch, idx) => {
      const x = 22 + idx * 30;
      const y = 37 + ((idx % 2 === 0 ? -1 : 1) * 4);
      const rotate = (idx % 2 === 0 ? -1 : 1) * (6 + idx * 2);
      return `<text x="${x}" y="${y}" font-family="monospace" font-size="28" font-weight="700" fill="#0f172a" transform="rotate(${rotate} ${x} ${y})">${ch}</text>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="100%" height="100%" rx="8" fill="#f1f5f9"/>
    ${lines}
    ${chars}
  </svg>`;
}

export async function createCaptcha(): Promise<{ captchaId: string; svg: string }> {
  const code = Array.from({ length: 5 }, () =>
    CAPTCHA_CHARS[Math.floor(Math.random() * CAPTCHA_CHARS.length)]
  ).join('');
  const captchaId = uuidv4();
  await setWithTtl(`captcha:${captchaId}`, code, CAPTCHA_TTL_SECONDS);
  return { captchaId, svg: buildCaptchaSvg(code) };
}

export async function verifyAndConsumeCaptcha(captchaId: string, answer: string): Promise<boolean> {
  const expected = await getAndDelete(`captcha:${captchaId}`);
  if (!expected) return false;
  return expected.toUpperCase() === answer.trim().toUpperCase();
}

export interface PendingRegistration {
  username: string;
  phone: string;
  email: string;
  dateOfBirth: string;
  location: string;
  state: string;
  district: string;
  city: string;
  pinCode: string;
}

export async function savePendingRegistration(data: PendingRegistration): Promise<void> {
  await setWithTtl(`reg:${data.phone}`, JSON.stringify(data), REG_TTL_SECONDS);
}

export async function consumePendingRegistration(phone: string): Promise<PendingRegistration | null> {
  const raw = await getAndDelete(`reg:${phone}`);
  if (!raw) return null;
  return JSON.parse(raw) as PendingRegistration;
}
