'use client';

import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function PWAInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setVisible(true);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setVisible(false);
    }
    setDeferredPrompt(null);
  };

  if (!visible) return null;

  return (
    <div className="pwa-install-prompt">
      <p className="text-sm font-medium">Install Civic Portal</p>
      <p className="text-xs text-white/80 mt-1">
        Add to your home screen for quick access to report issues.
      </p>
      <div className="flex gap-2 mt-3">
        <button
          onClick={handleInstall}
          className="bg-white text-primary-600 rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-secondary-100"
        >
          Install
        </button>
        <button
          onClick={() => setVisible(false)}
          className="bg-white/20 text-white rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-white/30"
        >
          Not now
        </button>
      </div>
    </div>
  );
}