import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: string | Date, options?: Intl.DateTimeFormatOptions): string {
  const d = new Date(date);
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...options,
  });
}

export function formatDateTime(date: string | Date): string {
  const d = new Date(date);
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeTime(date: string | Date): string {
  const d = new Date(date);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatDate(d);
}

export function getStatusColor(status: string): string {
  const colors: Record<string, string> = {
    SUBMITTED: 'status-submitted',
    ROUTED: 'status-routed',
    TRIAGE_QUEUE: 'status-triage_queue',
    ASSIGNED: 'status-assigned',
    IN_PROGRESS: 'status-in_progress',
    PENDING_FIELD_PROOF: 'status-pending_field_proof',
    PENDING_CITIZEN_VERIFICATION: 'status-pending_citizen_verification',
    DISPUTED: 'status-disputed',
    CLOSED: 'status-closed',
    CANCELLED: 'status-cancelled',
  };
  return colors[status] || 'badge-secondary';
}

export function getPriorityColor(priority: string): string {
  const colors: Record<string, string> = {
    LOW: 'priority-low',
    STANDARD: 'priority-standard',
    HIGH: 'priority-high',
    CRITICAL: 'priority-critical',
  };
  return colors[priority] || 'badge-secondary';
}

export function getRoleColor(role: string): string {
  const colors: Record<string, string> = {
    CITIZEN: 'role-citizen',
    FIELD_CREW: 'role-field_crew',
    DEPT_SUPERVISOR: 'role-dept_supervisor',
    DEPT_HEAD: 'role-dept_head',
    CITY_AUDITOR: 'role-city_auditor',
    ADMIN: 'role-admin',
  };
  return colors[role] || 'badge-secondary';
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout | null = null;
  return (...args: Parameters<T>) => {
    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}

export function generateId(): string {
  return Math.random().toString(36).substring(2, 15);
}