/** Pure state transitions for the service-worker update banners. */

export interface PwaUpdateState {
  supported: boolean;
  updateReady: boolean;
  updated: boolean;
}

export type PwaUpdateEvent =
  | { type: 'support'; supported: boolean }
  | { type: 'waiting' }
  | { type: 'waiting-cleared' }
  | { type: 'controller-change'; hadController: boolean };

export const INITIAL_PWA_UPDATE_STATE: PwaUpdateState = {
  supported: false,
  updateReady: false,
  updated: false,
};

export function reducePwaUpdate(
  state: PwaUpdateState,
  event: PwaUpdateEvent,
): PwaUpdateState {
  switch (event.type) {
    case 'support':
      return {
        ...state,
        supported: event.supported,
        updateReady: event.supported ? state.updateReady : false,
      };
    case 'waiting':
      return { ...state, updateReady: true };
    case 'waiting-cleared':
      return { ...state, updateReady: false };
    case 'controller-change':
      return event.hadController
        ? { ...state, updateReady: false, updated: true }
        : state;
  }
}
