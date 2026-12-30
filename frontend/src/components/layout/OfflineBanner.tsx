import { useEffect, useState } from 'react';
import { Icon } from '../ui/Icons';

/** Informational, non-blocking: saved local lessons remain usable offline. */
export function OfflineBanner() {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' || navigator.onLine,
  );

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2 border-b border-warning/30 bg-warning/5 px-4 py-2 text-[11px] font-medium text-primary print:hidden"
    >
      <Icon name="warning" size={13} className="shrink-0 text-warning" />
      <span>Offline — your saved lessons still work. Changes stay on this device.</span>
    </div>
  );
}
