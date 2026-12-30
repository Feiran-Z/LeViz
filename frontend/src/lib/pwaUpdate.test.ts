import { describe, expect, it } from 'vitest';
import {
  INITIAL_PWA_UPDATE_STATE,
  reducePwaUpdate,
  type PwaUpdateState,
} from './pwaUpdate';

function withController(overrides: Partial<PwaUpdateState> = {}): PwaUpdateState {
  return { ...INITIAL_PWA_UPDATE_STATE, supported: true, ...overrides };
}

describe('reducePwaUpdate', () => {
  it('starts with no update or installed banners', () => {
    expect(INITIAL_PWA_UPDATE_STATE).toEqual({
      supported: false,
      updateReady: false,
      updated: false,
    });
  });

  it('shows an update-ready state while a worker waits', () => {
    const waiting = reducePwaUpdate(withController(), { type: 'waiting' });
    expect(waiting.updateReady).toBe(true);
    expect(waiting.updated).toBe(false);
    expect(reducePwaUpdate(waiting, { type: 'waiting-cleared' }).updateReady).toBe(false);
  });

  it('does not call a first-install controller an installed update', () => {
    const state = withController();
    expect(
      reducePwaUpdate(state, { type: 'controller-change', hadController: false }),
    ).toEqual(state);
  });

  it('reports an update installed in another tab', () => {
    const state = reducePwaUpdate(withController({ updateReady: true }), {
      type: 'controller-change',
      hadController: true,
    });
    expect(state).toEqual({ supported: true, updateReady: false, updated: true });
  });

  it('clears an update-ready banner when support disappears', () => {
    const state = reducePwaUpdate(withController({ updateReady: true }), {
      type: 'support',
      supported: false,
    });
    expect(state.updateReady).toBe(false);
    expect(state.supported).toBe(false);
  });
});
