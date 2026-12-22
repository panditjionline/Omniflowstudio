export type GaEventName =
  | 'blueprint_uploaded'
  | 'sample_blueprint_downloaded'
  | 'video_generate_started'
  | 'video_generate_completed'
  | 'audio_uploaded';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * Lightweight, offline-safe Google Analytics 4 custom event helper.
 * Never throws when blocked by ad blockers, CSP, offline mode, or Node tests.
 */
export function trackEvent(
  eventName: GaEventName,
  params?: Record<string, string | number | boolean | undefined>,
): void {
  try {
    if (typeof window === 'undefined') return;
    window.gtag?.('event', eventName, params);
  } catch {
    // Ignore analytics errors so rendering and exports are never disrupted
  }
}
