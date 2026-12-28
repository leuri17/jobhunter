// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openUrl } from '@tauri-apps/plugin-opener';
import { openExternal } from './open-external';

vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: vi.fn() }));

const LINKEDIN_URL = 'https://www.linkedin.com/jobs/view/4100000001';

function setTauri(present: boolean): void {
  const target = window as unknown as Record<string, unknown>;
  if (present) target['__TAURI_INTERNALS__'] = {};
  else delete target['__TAURI_INTERNALS__'];
}

describe('openExternal', () => {
  let open: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.mocked(openUrl).mockReset();
    vi.mocked(openUrl).mockResolvedValue(undefined);
    open = vi.spyOn(window, 'open').mockReturnValue(null);
    setTauri(false);
  });

  afterEach(() => {
    open.mockRestore();
    setTauri(false);
  });

  it('falls back to window.open in a plain browser', async () => {
    await openExternal(LINKEDIN_URL);

    expect(open).toHaveBeenCalledWith(LINKEDIN_URL, '_blank', 'noopener,noreferrer');
    expect(openUrl).not.toHaveBeenCalled();
  });

  it('goes through the opener plugin inside the Tauri webview', async () => {
    setTauri(true);

    await openExternal(LINKEDIN_URL);

    expect(openUrl).toHaveBeenCalledTimes(1);
    expect(openUrl).toHaveBeenCalledWith(LINKEDIN_URL);
    expect(open).not.toHaveBeenCalled();
  });

  it('propagates a plugin failure instead of silently falling back', async () => {
    setTauri(true);
    vi.mocked(openUrl).mockRejectedValue(new Error('not allowed'));

    await expect(openExternal(LINKEDIN_URL)).rejects.toThrow('not allowed');
    expect(open).not.toHaveBeenCalled();
  });

  it('resolves once the plugin has opened the URL', async () => {
    setTauri(true);
    let settled = false;
    vi.mocked(openUrl).mockImplementation(async () => {
      settled = true;
    });

    await openExternal(LINKEDIN_URL);

    expect(settled).toBe(true);
  });
});
