import { useEffect, useState } from 'react';
import type { PwaUpdateState } from '../../lib/pwaUpdate';
import { Icon } from '../ui/Icons';

/**
 * Slim, non-dismissible update prompt. The reload action is owned by the app
 * so it can flush and save the current lesson before reloading.
 */
export function UpdateBanner({
  state,
  onReload,
}: {
  state: PwaUpdateState;
  onReload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const visible = state.updateReady || state.updated;

  useEffect(() => {
    if (!visible) setBusy(false);
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-strong bg-chrome px-4 py-2 text-[11px] text-primary print:hidden"
    >
      <Icon name="refresh" size={13} className="shrink-0" />
      <span className="min-w-0 flex-1 font-medium">
        {state.updateReady
          ? 'A new version of LeViz is ready.'
          : 'LeViz was updated in another tab. Reload to use it.'}
      </span>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void onReload().finally(() => setBusy(false));
        }}
      >
        {state.updateReady ? 'Reload to update' : 'Reload'}
      </button>
    </div>
  );
}
