import instructionsMarkdown from '../../public/ai/lesson-authoring.md?raw';

export const AI_INSTRUCTIONS_TEXT = instructionsMarkdown;

let browserUrl: string | null = null;

/**
 * The instructions are bundled so the browser-tab link can be a Blob URL from
 * the first render. Waiting for a fetch would leave the in-scope markdown URL
 * clickable for a moment, which installed-PWA navigation capture can redirect
 * into the app window.
 */
export function getBrowserInstructionsUrl(): string {
  if (browserUrl === null) {
    browserUrl = URL.createObjectURL(
      new Blob([instructionsMarkdown], { type: 'text/plain;charset=utf-8' }),
    );
  }
  return browserUrl;
}

export function resolveInstructionsHref(inAppWindow: boolean, canonicalUrl: string): string {
  return inAppWindow ? canonicalUrl : getBrowserInstructionsUrl();
}
