'use client';

import { useToastStore, ToastVariant } from '@/lib/toast';
import { cn } from '@/lib/utils';

const variantStyles: Record<ToastVariant, string> = {
  success: 'border-l-4 border-success-500',
  error: 'border-l-4 border-danger-500',
  warning: 'border-l-4 border-warning-500',
  info: 'border-l-4 border-primary-500',
};

const variantIcons: Record<ToastVariant, string> = {
  success: 'M5 13l4 4L19 7',
  error: 'M6 18L18 6M6 6l12 12',
  warning: 'M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z',
  info: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
};

const iconColors: Record<ToastVariant, string> = {
  success: 'text-success-500',
  error: 'text-danger-500',
  warning: 'text-warning-500',
  info: 'text-primary-500',
};

export function Toaster() {
  const { toasts, removeToast } = useToastStore();

  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 w-full max-w-sm px-4">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            'bg-white rounded-lg shadow-lg p-4 flex gap-3 animate-slide-up',
            variantStyles[t.variant]
          )}
          role="alert"
        >
          <svg
            className={cn('h-5 w-5 flex-shrink-0', iconColors[t.variant])}
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d={variantIcons[t.variant]} />
          </svg>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-secondary-900">{t.title}</p>
            {t.description && (
              <p className="text-sm text-secondary-500 mt-0.5">{t.description}</p>
            )}
          </div>
          <button
            onClick={() => removeToast(t.id)}
            className="text-secondary-400 hover:text-secondary-600 flex-shrink-0"
            aria-label="Dismiss"
          >
            <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      ))}
    </div>
  );
}