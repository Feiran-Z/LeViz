export type WakeLockStatus = 'idle' | 'active' | 'unsupported' | 'denied';

/** Minimal shape we need; browsers and tests can provide their own sentinel. */
export interface WakeLockSentinelLike {
  released: boolean;
  release(): Promise<void>;
  addEventListener(type: 'release', listener: () => void): void;
  removeEventListener(type: 'release', listener: () => void): void;
}

export interface WakeLockApiLike {
  request(type: 'screen'): Promise<WakeLockSentinelLike>;
}

export function getWakeLockApi(): WakeLockApiLike | null {
  if (typeof navigator === 'undefined') return null;
  const wakeLock = (navigator as unknown as { wakeLock?: WakeLockApiLike }).wakeLock;
  return wakeLock && typeof wakeLock.request === 'function' ? wakeLock : null;
}

/**
 * Owns one screen-wake-lock sentinel and serializes acquire/release calls.
 * The browser can release a sentinel on its own (backgrounded tab); a second
 * acquire after the tab becomes visible is expected and safe.
 */
export class ScreenWakeLockController {
  private sentinel: WakeLockSentinelLike | null = null;
  private wantActive = false;
  private disposed = false;
  private requestGeneration = 0;
  private statusValue: WakeLockStatus = 'idle';

  private readonly handleRelease = () => {
    if (!this.sentinel) return;
    this.sentinel.removeEventListener('release', this.handleRelease);
    this.sentinel = null;
    if (!this.disposed) this.setStatus('idle');
  };

  constructor(
    private readonly api: WakeLockApiLike | null,
    private readonly onChange: (status: WakeLockStatus) => void,
  ) {}

  get status(): WakeLockStatus {
    return this.statusValue;
  }

  private setStatus(status: WakeLockStatus): void {
    if (this.statusValue === status) return;
    this.statusValue = status;
    this.onChange(status);
  }

  setActive(active: boolean): Promise<void> {
    if (this.disposed) return Promise.resolve();
    this.wantActive = active;
    if (!active) return this.release();
    if (!this.api) {
      this.setStatus('unsupported');
      return Promise.resolve();
    }
    if (this.sentinel && !this.sentinel.released) {
      this.setStatus('active');
      return Promise.resolve();
    }
    return this.acquire();
  }

  retry(): Promise<void> {
    if (!this.wantActive || this.disposed) return Promise.resolve();
    return this.acquire();
  }

  private async acquire(): Promise<void> {
    if (!this.api || !this.wantActive || this.disposed) return;
    if (this.sentinel && !this.sentinel.released) {
      this.setStatus('active');
      return;
    }
    const generation = ++this.requestGeneration;
    try {
      const sentinel = await this.api.request('screen');
      if (this.disposed || !this.wantActive || generation !== this.requestGeneration) {
        void sentinel.release().catch(() => undefined);
        return;
      }
      this.sentinel = sentinel;
      sentinel.addEventListener('release', this.handleRelease);
      if (sentinel.released) {
        this.handleRelease();
        return;
      }
      this.setStatus('active');
    } catch {
      if (!this.disposed && generation === this.requestGeneration) {
        this.setStatus('denied');
      }
    }
  }

  async release(): Promise<void> {
    this.wantActive = false;
    this.requestGeneration += 1;
    const sentinel = this.sentinel;
    this.sentinel = null;
    if (sentinel) {
      sentinel.removeEventListener('release', this.handleRelease);
      if (!sentinel.released) {
        try {
          await sentinel.release();
        } catch {
          // The browser may have already released it; nothing else to do.
        }
      }
    }
    if (!this.disposed && !this.wantActive) this.setStatus('idle');
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.wantActive = false;
    this.requestGeneration += 1;
    const sentinel = this.sentinel;
    this.sentinel = null;
    if (sentinel) {
      sentinel.removeEventListener('release', this.handleRelease);
      if (!sentinel.released) void sentinel.release().catch(() => undefined);
    }
  }
}
