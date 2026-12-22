# desktop/ui/src/

## Responsibility

UI source root for the Tauri webview (React 19 + Vite). Owns the client bootstrap (`main.tsx`), the TanStack Router route-tree composition (`router.tsx`), and the global Tailwind v4 stylesheet/theme (`styles.css`). The entry HTML lives one level up at `desktop/ui/index.html`, which mounts `#root` and loads `main.tsx` as a module.

## Design

- `main.tsx` mounts a `createRoot` render under `StrictMode`, wrapping `RouterProvider` in `QueryClientProvider` so every route shares the singleton `queryClient` from `lib/query-client.ts`.
- Routing is **file-based**: the TanStack Router Vite plugin generates `routeTree.gen.ts` from `routes/`, and `main.tsx` mounts that tree. New screens use `createFileRoute('/path')`; the older `createRoute` modules (`jobs`, `pipeline`, `profile`, `runs`) still work but are the legacy pattern.
- `styles.css` imports `tailwindcss` and defines the dark-first design tokens in an `@theme` block (oklch color scale, `--radius`) consumed by components via Tailwind utilities.
- Subfolders: `lib/` (sidecar API client, SSE hook, types, utils), `routes/` (one module per screen: index/jobs/pipeline/runs/profile/filters/settings plus `__root` layout), `components/` (shared presentational pieces + `components/ui/` primitives). Absolute imports resolve through the `@/*` alias. `components/shared/ui/` holds cross-page atoms (`triage-status-badge.tsx`, `score-badge.tsx`, `filter-verdict-badge.tsx`, `list-states.tsx`) and `components/shared/features/jobs/` the jobs feature — the triage mutation hook (`use-job-decision.ts`), the URL contract (`jobs-search-schema.ts`, `use-jobs-search.ts`), the row view model (`job-row-view-model.ts`) and the list itself (table, toolbar, bulk bar, keyboard handling). They talk to the `/api/jobs/*` routes through `lib/api.ts`, and the UI declares the `TriageStatus` union locally because `@jobhunter/core/triage` is not browser-safe.

## Flow

`index.html` -> `main.tsx` -> `queryClient` + `router` -> `routes/__root.tsx` renders the persistent sidebar shell and `<Outlet />` -> the matched route component fetches through React Query into `lib/api.ts` (HTTP) or subscribes via `lib/sse.ts` (`EventSource`) against the local sidecar. Global styles are side-effect imported by `main.tsx` before first paint.

## Integration

Bundled by `desktop/ui/vite.config.ts` into the asset dir loaded by the Tauri shell; all backend traffic goes to `desktop/sidecar/` over the resolved sidecar base URL. Domain types come from the `@jobhunter/core` workspace package via `lib/types.ts`.

Sub-maps: [lib/](/desktop/ui/src/lib/codemap.md)
