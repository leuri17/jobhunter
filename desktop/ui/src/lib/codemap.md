# desktop/ui/src/lib/

## Responsibility

Shared frontend utilities for the desktop webview: typed HTTP client targeting the Tauri sidecar, Server-Sent Events consumer for streaming pipeline output, sidecar URL resolution for dev vs production builds, React Query client configuration, shared API type definitions, and a generic class-name helper.

## Design

- `api.ts` exposes a single `api` object whose methods map 1:1 to sidecar routes (`listJobs` takes the typed `ListJobsParams`: `state`, `limit`, `page`, `q`, `sort`, `run`, `triage`, `minScore`); a private `request<T>()` helper centralizes fetch, JSON encoding, and error normalization into `ApiError` (an unparseable non-JSON 5xx body — e.g. the Vite dev proxy's synthesized 502 page when the sidecar is down — maps to `sidecar_unreachable`). `notifyPipelineComplete()` invokes a best-effort Tauri command for OS notifications.
- `sidecar-url.ts` resolves the sidecar base URL plus an `isFallback` flag: production binaries call the Tauri IPC command `sidecar_port` to obtain the OS-assigned port; dev mode (no Tauri) falls back to `VITE_SIDECAR_PORT` or `DEFAULT_DEV_PORT` (14231). When `isFallback === true`, both IPC and env resolution failed and the URL is almost certainly wrong; the same file exports `pingSidecar(url)` that probes `/api/health` with a 2 s `AbortController` timeout.
- `sse.ts` exports the React hook `usePipelineEvents(runId)` which opens an `EventSource` against `/api/pipeline/:runId/events`, appends `log` events to a buffered line list, collects structured `progress` events (stage transitions + stats snapshots), raises `pendingConfirmation` while the scoring cost gate is open (cleared at the terminal event), resolves on the terminal `done` event (firing `notifyPipelineComplete`), and degrades to `status: 'error'` on transport failure. The terminal event's `error` payload surfaces as `runError` (code + message) for dialog-tier routing, distinct from the transport `error`.
- `error-surfaces.ts` encodes the severity → surface decision rule for user-facing errors (issue #200): which circumstances map to toast, dialog, the route `ErrorBoundary`, or the ambient banner, plus the action-required error codes (`ai_provider_unavailable`, `ai_provider_api_key_missing`, `no_active_profile`, `no_active_filter`) and their guidance copy. Guidance data only — call sites keep making the direct `toast.add(...)` / `<ApiErrorDialog />` calls.
- `open-external.ts` exports `openExternal(url)`: inside the Tauri webview it goes through `tauri-plugin-opener` (whose capability scopes it to `https://www.linkedin.com/**`), and a plain browser falls back to `window.open(url, '_blank', 'noopener,noreferrer')`. A plugin rejection propagates rather than silently degrading to a no-op `window.open` inside the shell.
- `query-client.ts` constructs a singleton `QueryClient` with `staleTime: 5_000`, `retry: 1`, and `refetchOnWindowFocus: false`.
- `types.ts` re-exports zod-derived payload types from `@jobhunter/core/*` (`@jobhunter/core/config`, `profile`, `inspection`) and declares versioned response envelopes (`schemaVersion: 1`) that mirror `desktop/sidecar/src/routes/*` handlers.
- `utils.ts` provides `cn(...)`, a `clsx` + `tailwind-merge` wrapper for composing Tailwind class names.

## Flow

UI page/hook -> `api.<method>()` (e.g. `api.listJobs`, `api.getConfig`, `api.runPipeline`) -> `request<T>()` calls `resolveSidecar()` and reads `.url` -> `fetch` against the sidecar -> typed JSON response (e.g. `ListJobsResponse`, `ConfigResponse`). For streaming, `usePipelineEvents(runId)` -> `resolveSidecar()` -> `EventSource('/api/pipeline/:runId/events')` -> incremental `log`/`done` events -> terminal state fires `notifyPipelineComplete`. React Query caches the request layer via the shared `queryClient` singleton.

## Integration

Imported by UI page components (`desktop/ui/src/pages/*`) and feature hooks. Talks to the local HTTP routes exposed by `desktop/sidecar/` (Axum handlers). Request/response shapes are kept in lockstep with the sidecar through the shared types in `types.ts`, which source domain types from the `@jobhunter/core` workspaces.
