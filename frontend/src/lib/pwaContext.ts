const APP_WINDOW_MEDIA_QUERIES = [
  '(display-mode: standalone)',
  '(display-mode: minimal-ui)',
  '(display-mode: fullscreen)',
  '(display-mode: window-controls-overlay)',
] as const;

export function isAppWindow(
  matches: (query: string) => boolean,
  iosStandalone: boolean,
): boolean {
  return iosStandalone || APP_WINDOW_MEDIA_QUERIES.some((query) => matches(query));
}

export function inInstalledAppWindow(): boolean {
  return isAppWindow(
    (query) => window.matchMedia(query).matches,
    (navigator as Navigator & { standalone?: boolean }).standalone === true,
  );
}
