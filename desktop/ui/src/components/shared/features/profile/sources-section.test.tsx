// @vitest-environment happy-dom
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SourcesSection } from './sources-section';
import { toast } from '@/components/ui/toast';
import { api, ApiError } from '@/lib/api';
import type { ProfileSourceRow } from '@/lib/types';
import * as profileUpload from '@/lib/profile-upload';

vi.mock('@/components/ui/toast', () => ({
  toast: { add: vi.fn() },
}));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ApiError: actual.ApiError,
    api: {
      listSources: vi.fn(),
      deleteSource: vi.fn(),
      importSources: vi.fn(),
    },
  };
});

vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: vi.fn(),
}));

vi.mock('@/lib/profile-upload', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/profile-upload')>();
  return {
    ...actual,
    isTauriWebview: vi.fn(),
  };
});

const sourceRow = (over: Partial<ProfileSourceRow> = {}): ProfileSourceRow => ({
  id: 1,
  sourceType: 'pdf',
  originalFilename: 'resume.pdf',
  originalAbsolutePath: '/home/user/resume.pdf',
  storedPath: '/data/resume.pdf',
  mimeType: 'application/pdf',
  fileSize: 145408,
  sha256: '7b91d34abcdefea14'.padEnd(64, '0'),
  importTimestamp: '2026-11-01T10:00:00.000Z',
  extractedTextHash: null,
  textExtractionStatus: 'success',
  textExtractionMessage: null,
  warnings: [],
  ...over,
});

function renderSection() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SourcesSection />
    </QueryClientProvider>,
  );
}

describe('SourcesSection', () => {
  beforeEach(() => {
    vi.mocked(profileUpload.isTauriWebview).mockReturnValue(true);
    vi.mocked(api.listSources).mockResolvedValue({
      schemaVersion: 1,
      sources: [sourceRow()],
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('rejects a wrong-type pick with a toast and imports nothing', async () => {
    vi.mocked(api.listSources).mockResolvedValue({ schemaVersion: 1, sources: [] });
    const { open } = await import('@tauri-apps/plugin-dialog');
    vi.mocked(open).mockResolvedValue('/b/notes.docx');
    renderSection();
    fireEvent.click(screen.getByRole('button', { name: /add a source file/i }));
    await waitFor(() => {
      const titles = vi.mocked(toast.add).mock.calls.map((c) => String(c[0]?.title));
      expect(titles.some((t) => t.includes('notes.docx'))).toBe(true);
    });
    expect(api.importSources).not.toHaveBeenCalled();
  });

  it('disables the add row at the single-source cap (#282)', async () => {
    renderSection();
    const capped = await screen.findByRole('button', { name: /source limit reached \(1 of 1\)/i });
    expect((capped as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Remove a source file to add another.')).toBeDefined();
  });

  it('is a silent no-op when the dialog is cancelled', async () => {
    vi.mocked(api.listSources).mockResolvedValue({ schemaVersion: 1, sources: [] });
    const { open } = await import('@tauri-apps/plugin-dialog');
    vi.mocked(open).mockResolvedValue(null);
    renderSection();
    fireEvent.click(screen.getByRole('button', { name: /add a source file/i }));
    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(api.importSources).not.toHaveBeenCalled();
    expect(toast.add).not.toHaveBeenCalled();
  });

  it('renders a disabled add row in non-Tauri dev mode', async () => {
    vi.mocked(profileUpload.isTauriWebview).mockReturnValue(false);
    renderSection();
    const disabled = await screen.findByRole('button', {
      name: /available in the desktop app/i,
    });
    expect((disabled as HTMLButtonElement).disabled).toBe(true);
  });

  it('asks for confirmation before deleting a source', async () => {
    vi.mocked(api.deleteSource).mockResolvedValue({ schemaVersion: 1, removed: true });
    renderSection();
    await screen.findByText('resume.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Remove resume.pdf' }));
    expect(screen.getByText('Remove source file?')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Remove file' }));
    await waitFor(() => expect(api.deleteSource).toHaveBeenCalledWith(1));
  });

  it('marks the first source Primary and the rest Supplement', async () => {
    vi.mocked(api.listSources).mockResolvedValue({
      schemaVersion: 1,
      sources: [
        sourceRow(),
        sourceRow({ id: 2, originalFilename: 'supplement.md', sourceType: 'markdown' }),
      ],
    });
    renderSection();
    await screen.findByText('resume.pdf');
    expect(screen.getByText('Primary')).toBeDefined();
    expect(screen.getByText('Supplement')).toBeDefined();
  });
});

describe('SourcesSection error surfacing', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows a dialog when import fails, not just a toast', async () => {
    vi.mocked(profileUpload.isTauriWebview).mockReturnValue(true);
    vi.mocked(api.listSources).mockResolvedValue({ schemaVersion: 1, sources: [] });
    const { open } = await import('@tauri-apps/plugin-dialog');
    vi.mocked(open).mockResolvedValue(['/a/cv.pdf']);
    vi.mocked(api.importSources).mockRejectedValue(
      new ApiError(500, 'source_import_failed', 'Source file does not exist'),
    );
    renderSection();
    fireEvent.click(screen.getByRole('button', { name: /add a source file/i }));
    await waitFor(() => expect(screen.getByText('Import failed')).toBeDefined());
    const titles = vi.mocked(toast.add).mock.calls.map((c) => String(c[0]?.title));
    expect(titles.some((t) => t.includes('Import failed'))).toBe(false);
  });

  it('shows a dialog when removal fails', async () => {
    vi.mocked(api.listSources).mockResolvedValue({
      schemaVersion: 1,
      sources: [sourceRow()],
    });
    vi.mocked(api.deleteSource).mockRejectedValue(new ApiError(500, 'internal_error', 'boom'));
    renderSection();
    await screen.findByText('resume.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Remove resume.pdf' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove file' }));
    await waitFor(() => expect(screen.getByText('Remove failed')).toBeDefined());
  });
});

describe('SourcesSection failed-import guidance (#267)', () => {
  const META = 'sha256:7b91d34a…0000 · 142 KB · PDF';

  beforeEach(() => {
    vi.mocked(profileUpload.isTauriWebview).mockReturnValue(true);
    vi.mocked(api.listSources).mockResolvedValue({
      schemaVersion: 1,
      sources: [sourceRow()],
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  async function renderSourceRow(over: Partial<ProfileSourceRow> = {}) {
    vi.mocked(api.listSources).mockResolvedValue({
      schemaVersion: 1,
      sources: [sourceRow(over)],
    });
    renderSection();
    return screen.findByText(/sha256:7b91d34a/);
  }

  it('tells the user to remove a file that could not be read, not to try it again', async () => {
    vi.mocked(api.listSources).mockResolvedValue({ schemaVersion: 1, sources: [] });
    vi.mocked(api.importSources).mockResolvedValue({
      schemaVersion: 1,
      status: 'failure',
      counts: { total: 1, extracted: 0, failed: 1, reused: 0 },
      sources: [],
      failedSourcePaths: [],
    });
    const { open } = await import('@tauri-apps/plugin-dialog');
    vi.mocked(open).mockResolvedValue('/a/cv.pdf');
    renderSection();
    fireEvent.click(screen.getByRole('button', { name: /add a source file/i }));

    await waitFor(() => expect(toast.add).toHaveBeenCalledTimes(1));
    expect(toast.add).toHaveBeenCalledWith({
      title:
        'Imported 0 of 1 file(s). 1 could not be read. Remove it from the list, then try a different file.',
      type: 'warning',
    });
  });

  it('counts a file that could not be read once, as the sidecar reports it', async () => {
    vi.mocked(api.listSources).mockResolvedValue({ schemaVersion: 1, sources: [] });
    vi.mocked(api.importSources).mockResolvedValue({
      schemaVersion: 1,
      status: 'failure',
      counts: { total: 1, extracted: 0, failed: 1, reused: 0 },
      sources: [],
      failedSourcePaths: ['/a/image-only.pdf'],
    });
    const { open } = await import('@tauri-apps/plugin-dialog');
    vi.mocked(open).mockResolvedValue('/a/image-only.pdf');
    renderSection();
    fireEvent.click(screen.getByRole('button', { name: /add a source file/i }));

    await waitFor(() => expect(toast.add).toHaveBeenCalledTimes(1));
    expect(toast.add).toHaveBeenCalledWith({
      title:
        'Imported 0 of 1 file(s). 1 could not be read. Remove it from the list, then try a different file.',
      type: 'warning',
    });
  });

  it('labels a failed source instead of printing its raw status', async () => {
    const meta = await renderSourceRow({ textExtractionStatus: 'failed' });
    expect(meta.textContent).toBe(`${META} · Text extraction failed`);
    expect(meta.nextElementSibling).toBeNull();
  });

  it('labels a source that has not been extracted yet', async () => {
    const meta = await renderSourceRow({ textExtractionStatus: 'pending' });
    expect(meta.textContent).toBe(`${META} · Not extracted yet`);
    expect(meta.nextElementSibling).toBeNull();
  });

  it('labels an extracted source and adds no reason line', async () => {
    const meta = await renderSourceRow({ textExtractionStatus: 'success' });
    expect(meta.textContent).toBe(`${META} · Text extracted`);
    expect(meta.nextElementSibling).toBeNull();
  });

  it('explains a failed source in the row, without hovering', async () => {
    const meta = await renderSourceRow({
      textExtractionStatus: 'failed',
      textExtractionMessage: 'ocr_required',
    });
    const reason = await screen.findByText(
      'This PDF has no selectable text. Use a file with a text layer.',
    );
    expect(meta.parentElement?.contains(reason)).toBe(true);
    expect(screen.queryByText('ocr_required')).toBeNull();
  });

  it('explains a source that could not be saved to the library', async () => {
    const meta = await renderSourceRow({
      textExtractionStatus: 'failed',
      textExtractionMessage: 'profile_source_storage_error',
    });
    const reason = await screen.findByText('The file could not be saved to your library.');
    expect(meta.parentElement?.contains(reason)).toBe(true);
  });

  it('shows any other extractor message as it is', async () => {
    const meta = await renderSourceRow({
      textExtractionStatus: 'failed',
      textExtractionMessage: 'PDF text extraction failed: Unexpected end of file',
    });
    const reason = await screen.findByText('PDF text extraction failed: Unexpected end of file');
    expect(meta.parentElement?.contains(reason)).toBe(true);
  });

  it.each([
    ['empty_pdf', 'The file is empty.'],
    ['encrypted_pdf', 'This PDF is password-protected. Use an unlocked copy.'],
    ['malformed_pdf', 'This file could not be read as a PDF. It may be damaged.'],
  ])('explains a source the PDF extractor rejected with %s', async (message, sentence) => {
    const meta = await renderSourceRow({
      textExtractionStatus: 'failed',
      textExtractionMessage: message,
    });
    const reason = await screen.findByText(sentence);
    expect(meta.parentElement?.contains(reason)).toBe(true);
    expect(screen.queryByText(message)).toBeNull();
  });
});
