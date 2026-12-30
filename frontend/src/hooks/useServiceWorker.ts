import { useEffect, useRef, useState } from 'react';
import {
  INITIAL_PWA_UPDATE_STATE,
  reducePwaUpdate,
  type PwaUpdateState,
} from '../lib/pwaUpdate';
import { prepareForReload } from '../stores/lessonSession';
import { useUiStore } from '../stores/uiStore';

const UPDATE_CHECK_INTERVAL_MS = 5 * 60_000;
const WAITING_TIMEOUT_MS = 5_000;

/**
 * Registers the generated production service worker and exposes its update
 * banner state. It never reloads by itself: a teacher explicitly applies an
 * update after the current lesson has been flushed and saved.
 */
export function useServiceWorker(): {
  state: PwaUpdateState;
  reloadForUpdate: () => Promise<void>;
} {
  const [state, setState] = useState<PwaUpdateState>(() => ({
    ...INITIAL_PWA_UPDATE_STATE,
    supported: import.meta.env.PROD && 'serviceWorker' in navigator,
  }));
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const reloadRequestedRef = useRef(false);
  const hadControllerRef = useRef(false);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return undefined;

    const container = navigator.serviceWorker;
    hadControllerRef.current = container.controller !== null;
    let disposed = false;
    let lastCheck = 0;
    let cleanupRegistration = () => {};
    let cleanupInstalling = () => {};

    const dispatch = (event: Parameters<typeof reducePwaUpdate>[1]) => {
      setState((current) => reducePwaUpdate(current, event));
    };

    const trackWaiting = (registration: ServiceWorkerRegistration) => {
      if (!disposed) {
        // A waiting worker on an uncontrolled page is a first install, not an
        // update the teacher should be asked to apply.
        if (!container.controller) {
          dispatch({ type: 'waiting-cleared' });
        } else {
          dispatch({ type: registration.waiting ? 'waiting' : 'waiting-cleared' });
        }
      }
    };

    const onControllerChange = () => {
      if (disposed || reloadRequestedRef.current) return;
      dispatch({
        type: 'controller-change',
        hadController: hadControllerRef.current,
      });
    };
    container.addEventListener('controllerchange', onControllerChange);

    const register = async () => {
      try {
        const registration = await container.register(
          `${import.meta.env.BASE_URL}sw.js`,
          {
            scope: import.meta.env.BASE_URL,
            updateViaCache: 'none',
          },
        );
        if (disposed) return;
        registrationRef.current = registration;
        if (!registration.waiting && !container.controller) {
          dispatch({ type: 'waiting-cleared' });
        } else {
          trackWaiting(registration);
        }

        const onUpdateFound = () => {
          const installing = registration.installing;
          if (!installing) return;
          cleanupInstalling();
          const onStateChange = () => {
            if (installing.state === 'installed') trackWaiting(registration);
            else if (installing.state === 'redundant') {
              dispatch({ type: 'waiting-cleared' });
            }
          };
          installing.addEventListener('statechange', onStateChange);
          cleanupInstalling = () =>
            installing.removeEventListener('statechange', onStateChange);
        };
        registration.addEventListener('updatefound', onUpdateFound);
        cleanupRegistration = () =>
          registration.removeEventListener('updatefound', onUpdateFound);
      } catch {
        // A failed registration must not break the local app.
      }
    };
    void register();

    const checkForUpdate = () => {
      const now = Date.now();
      if (now - lastCheck < UPDATE_CHECK_INTERVAL_MS) return;
      lastCheck = now;
      void registrationRef.current?.update().catch(() => undefined);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkForUpdate();
    };
    const onOnline = () => checkForUpdate();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);

    return () => {
      disposed = true;
      container.removeEventListener('controllerchange', onControllerChange);
      cleanupRegistration();
      cleanupInstalling();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  const reloadForUpdate = async () => {
    const waiting = registrationRef.current?.waiting ?? null;
    const prepared = await prepareForReload();
    if (!prepared.ok) {
      useUiStore.getState().notify(prepared.message, 'warning');
      return;
    }

    reloadRequestedRef.current = true;
    if (!waiting) {
      window.location.reload();
      return;
    }

    const controllerChanged = new Promise<void>((resolve) => {
      navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
        once: true,
      });
    });
    waiting.postMessage({ type: 'SKIP_WAITING' });
    await Promise.race([
      controllerChanged,
      new Promise<void>((resolve) => window.setTimeout(resolve, WAITING_TIMEOUT_MS)),
    ]);
    window.location.reload();
  };

  return { state, reloadForUpdate };
}
