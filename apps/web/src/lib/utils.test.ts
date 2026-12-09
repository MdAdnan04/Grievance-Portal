import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  formatRelativeTime,
  formatDate,
  getStatusColor,
  getPriorityColor,
  getRoleColor,
  formatFileSize,
  cn,
} from '../lib/utils';

describe('formatRelativeTime', () => {
  const now = new Date('2026-12-03T12:00:00Z');

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns Just now for sub-minute differences', () => {
    expect(formatRelativeTime(new Date('2026-12-03T11:59:45Z'))).toBe('Just now');
  });

  it('returns minutes ago', () => {
    expect(formatRelativeTime(new Date('2026-12-03T11:45:00Z'))).toBe('15m ago');
  });

  it('returns hours ago', () => {
    expect(formatRelativeTime(new Date('2026-12-03T09:00:00Z'))).toBe('3h ago');
  });

  it('returns days ago', () => {
    expect(formatRelativeTime(new Date('2026-11-28T12:00:00Z'))).toBe('5d ago');
  });

  it('returns formatted date for older than 7 days', () => {
    expect(formatRelativeTime(new Date('2026-10-01T12:00:00Z'))).toContain('Oct');
  });
});

describe('formatDate', () => {
  it('formats a date string', () => {
    expect(formatDate('2026-12-03T12:00:00Z')).toBe('Dec 3, 2026');
  });
});

describe('getStatusColor', () => {
  it('returns color for known statuses', () => {
    expect(getStatusColor('SUBMITTED')).toBe('status-submitted');
    expect(getStatusColor('CLOSED')).toBe('status-closed');
    expect(getStatusColor('UNKNOWN')).toBe('badge-secondary');
  });
});

describe('getPriorityColor', () => {
  it('returns color for known priorities', () => {
    expect(getPriorityColor('CRITICAL')).toBe('priority-critical');
    expect(getPriorityColor('LOW')).toBe('priority-low');
    expect(getPriorityColor('UNKNOWN')).toBe('badge-secondary');
  });
});

describe('getRoleColor', () => {
  it('returns color for known roles', () => {
    expect(getRoleColor('ADMIN')).toBe('role-admin');
    expect(getRoleColor('CITIZEN')).toBe('role-citizen');
    expect(getRoleColor('UNKNOWN')).toBe('badge-secondary');
  });
});

describe('formatFileSize', () => {
  it('formats bytes correctly', () => {
    expect(formatFileSize(0)).toBe('0 Bytes');
    expect(formatFileSize(1024)).toBe('1 KB');
    expect(formatFileSize(1048576)).toBe('1 MB');
  });
});

describe('cn', () => {
  it('merges class names', () => {
    expect(cn('a', 'b')).toBe('a b');
    expect(cn('a', null, undefined, false, 'b')).toBe('a b');
  });
});
