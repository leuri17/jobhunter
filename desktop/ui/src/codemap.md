# desktop/ui/src/

## Responsibility

UI source root for the Tauri webview (React 19 + Vite). Owns the client bootstrap (`main.tsx`), the TanStack Router route-tree composition (`router.tsx`), and the global Tailwind v4 stylesheet/theme (`styles.css`). The entry HTML lives one level up at `desktop/ui/index.html`, which mounts `#root` and loads `main.tsx` as a module.

## Design

- `main.tsx` mounts a `createRoot` render under `StrictMode`, wrapping `RouterProvider` in `QueryClientProvider` so every route shares the singleton `queryClient` from `lib/query-client.ts`.
- Routing is **file-based**: the TanStack Router Vite plugin generates `routeTree.gen.ts` from `routes/`, and `main.tsx` mounts that tree. `createFileRoute('/path')` is the pattern for every screen; `pipeline`, `profile` and `runs` still use the legacy `createRoute` modules. `/jobs` is a file route whose validated search params are the single source of truth, and `/jobs/$jobId` (`jobs_.$jobId.tsx`) is its non-nested sibling: the trailing underscore keeps it out of `/jobs`'s nesting, so both routes stay children of `__root__` and `/jobs` keeps its own route id, component and pending component: its `validateSearch` returns only what differs from the defaults, because the router writes a validated search back into the URL on every transition.
- `styles.css` imports `tailwindcss` and defines the dark-first design tokens in an `@theme` block (oklch color scale, `--radius`) consumed by components via Tailwind utilities.
- Subfolders: `lib/` (sidecar API client, SSE hook, types, utils), `routes/` (one module per screen: index/jobs/pipeline/runs/profile/filters/settings plus `__root` layout), `components/` (shared presentational pieces + `components/ui/` primitives). Absolute imports resolve through the `@/*` alias. `components/shared/ui/` holds cross-page atoms (`triage-status-badge.tsx`, `score-badge.tsx`, `filter-verdict-badge.tsx`, `list-states.tsx`, `api-error-dialog.tsx`) and `components/shared/features/jobs/` the jobs feature (search schema, row view model, toolbar, table, empty states, bulk bar, list keyboard hook, the shared list query seam, the list session and scroll-restoration module, the description-block splitter and rule-reason map, the triage cache patcher, the optimistic `use-job-decision.ts` mutation hook with Undo, and the whole job-detail surface — header, triage controls, notes, nav, keyboard, verdict / description / score / history / model & usage / raw-payload sections and the re-evaluate dry-run dialog); both talk to the `/api/jobs/*` decision routes through `lib/api.ts`, and the UI declares the `TriageStatus` union locally because `@jobhunter/core/triage` is not browser-safe.

## Flow

`index.html` -> `main.tsx` -> `queryClient` + `router` -> `routes/__root.tsx` renders the persistent sidebar shell and `<Outlet />` -> the matched route component fetches through React Query into `lib/api.ts` (HTTP) or subscribes via `lib/sse.ts` (`EventSource`) against the local sidecar. Global styles are side-effect imported by `main.tsx` before first paint.

## Integration

Bundled by `desktop/ui/vite.config.ts` into the asset dir loaded by the Tauri shell; all backend traffic goes to `desktop/sidecar/` over the resolved sidecar base URL. Domain types come from the `@jobhunter/core` workspace package via `lib/types.ts`.

Sub-maps: [lib/](/desktop/ui/src/lib/codemap.md)
