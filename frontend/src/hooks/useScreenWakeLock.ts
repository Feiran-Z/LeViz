import { useEffect, useRef, useState } from 'react';
import {
  getWakeLockApi,
  ScreenWakeLockController,
  type WakeLockStatus,
} from '../lib/wakeLock';

/**
 * Hold a screen Wake Lock while `active` and the document is visible. Browsers
 * may release a lock without warning when a tab is backgrounded, so returning
 * to the tab re-requests it. Unsupported or denied browsers keep working.
 */
export function useScreenWakeLock(active: boolean): WakeLockStatus {
  const [status, setStatus] = useState<WakeLockStatus>('idle');
  const controllerRef = useRef<ScreenWakeLockController | null>(null);

  useEffect(() => {
    const controller = new ScreenWakeLockController(getWakeLockApi(), setStatus);
    controllerRef.current = controller;
    return () => {
      controllerRef.current = null;
      controller.dispose();
    };
  }, []);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return undefined;
    const apply = () => {
      void controller.setActive(active && document.visibilityState === 'visible');
    };
    apply();
    document.addEventListener('visibilitychange', apply);
    return () => {
      document.removeEventListener('visibilitychange', apply);
      if (!active) void controller.setActive(false);
    };
  }, [active]);

  // A denial or an unexpected browser release gets another chance on the next
  // teacher interaction; this also covers browsers that require a gesture.
  useEffect(() => {
    if (!active || (status !== 'denied' && status !== 'idle')) return undefined;
    const retry = () => {
      if (document.visibilityState === 'visible') void controllerRef.current?.retry();
    };
    window.addEventListener('pointerdown', retry);
    window.addEventListener('keydown', retry);
    return () => {
      window.removeEventListener('pointerdown', retry);
      window.removeEventListener('keydown', retry);
    };
  }, [active, status]);

  return status;
}
