import { openUrl } from '@tauri-apps/plugin-opener';

/** `true` inside the Tauri webview, `false` in a plain browser (dev, Playwright). */
function inTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Opens a URL in the OS browser.
 *
 * The shell has no URL opener of its own and `window.open` is unreliable in the
 * webview, so the Tauri path goes through `tauri-plugin-opener` — whose
 * capability scopes it to `https://www.linkedin.com/**`. A plain browser falls
 * back to `window.open`. A rejection inside the shell propagates: the caller
 * decides how to surface it, rather than a silent no-op pretending it worked.
 */
export async function openExternal(url: string): Promise<void> {
  if (inTauri()) {
    await openUrl(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
