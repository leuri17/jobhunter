# desktop/sidecar/src/

HTTP server entry point for the Jobhunter sidecar process. Boosts a Fastify instance, loads runtime configuration, wires shared error mapping, exposes an SSE helper, and registers the route modules that back the Tauri UI.

## Responsibility

- HTTP server bootstrap and lifecycle (Fastify).
- Runtime configuration loader (`env.ts`).
- Secrets backend resolution: OS keychain via the Tauri shell's loopback
  bridge, with a never-silent fallback to the plaintext file store
  (`secrets-backend.ts`).
- SSE response primitive used by streaming routes (`sse.ts`).
- Error → HTTP status / JSON envelope mapping (`errors.ts`).

## Design

- **Fastify app**: `buildServer` constructs a `FastifyInstance` with a JSON logger (`LOG_LEVEL`), a global error handler that delegates to `statusFor` + `envelopeFor`, and a `/api/health` probe (route logger silenced via `healthProbeLogging()` — successful probes write no records; failed probes are re-emitted at `error`). Each route module from `./routes/` is mounted via `register*Routes` / `registerPathsRoute`.
- **Env loader** (`readEnv`): parses `JOBHUNTER_SIDECAR_PORT` (integer, `0` for OS-assigned); host is pinned to `127.0.0.1`. Returns the immutable `SidecarEnv` contract consumed by `buildServer`.
- **SSE helper** (`initSseHeaders`, `writeSseEvent<T>`, `closeSse`): low-level wrappers around `node:http.ServerResponse` that set `text/event-stream` headers, serialize `event:` / multi-line `data:` frames, and terminate the stream.
- **Error middleware** (`statusFor`, `envelopeFor`): maps `ApplicationError.exitCode` to HTTP semantics (`2→400`, `3→404`, `4→409`, `5→502`, else `5xx`/`500`) and produces a versioned `{ schemaVersion, error: { code, message, details } }` envelope. An error that is not an `ApplicationError` but carries a 4xx `statusCode` — Fastify's body parser raising one before any handler runs (#379) — is a client error: it answers with that status in the same envelope with fixed copy (`FST_ERR_CTP_INVALID_JSON_BODY` as `400 invalid_json_body`, `FST_ERR_CTP_EMPTY_JSON_BODY` as `400 empty_json_body`, anything else as `invalid_request`) and logs one `sidecar: client_error` line to stderr, no stack trace; every other non-`ApplicationError` is still `500 internal_error` with the stack on stderr.
- **Secrets api-key routes** (`routes/config.ts`): every route is scoped to one provider (#359) — `provider` in the query (PUT also accepts it in the body), defaulting to the saved config's; an unknown id is `400 invalid_provider` and each response echoes `provider`. GET/DELETE return the masked key status for that provider (DELETE removes only its slot); PUT probes the submitted key against the **selected** provider's endpoint via `AiProviderClient.validate()` (`models.list()` — no token cost) and persists only that provider's slot on success. Validation failures reject with real HTTP error statuses in the versioned error envelope — a rejected key (auth/permission/billing) as **401**, an unverifiable one (network/timeout/server/rate-limit/unknown) as **503**, both `{ schemaVersion, error: { code, message, details } }` — classified in the route, not via `statusFor` (which would map the CLI exit code); the stored key is never touched on failure. The statuses exist so the UI's `ApiErrorDialog` path applies (issue #213). The validator is injectable through `buildServer({ validateApiKey })` so tests stay off the network.
- **Models route** (`routes/ai-provider.ts`): `GET /api/ai-provider/models` returns the sorted model ids the selected provider's key (secrets store → env) can access, via `AiProviderClient.listModels()` on a 10 s timeout. `?provider=` picks the endpoint and key slot (default the saved config's); `custom` also needs `?baseUrl=`. OpenRouter lists without a key (public catalog); for other providers, no key → `200 { configured: false, models: [] }` so the UI keeps free-text entry; failures classify through the same 401/503 rule as key validation (`classifyKeyValidationFailure`, shared from `routes/config.ts`). Injectable through `buildServer({ listModels })` (issue #235).
- **Secrets backend** (`secrets-backend.ts`): `resolveSecretsBackend` picks the OS-keychain store (`KeychainSecretsStore` over `SocketKeychainTransport`) when the shell passed `JOBHUNTER_SECRETS_BRIDGE_PORT`/`_TOKEN` and a one-shot probe succeeds, else falls back to `FileSecretsStore` with a stable reason token (`bridge_not_configured` for standalone dev/test runs, `keychain_unavailable` when the probe failed). `getSecretsBackend` memoizes the first resolution per process (`resetSecretsBackendForTest` for tests). `buildServer` logs one `secrets.backend.resolved` boot record (warn when a reason is present) so the fallback is never silent. Routes receive it through `buildServer({ secretsBackend })` for test injection.
- **Shutdown**: `main` installs `SIGTERM`/`SIGINT` handlers that abort in-flight pipeline runs (`abortAllActiveRuns`), race `server.close()` against a 5 s deadline, and exit non-zero on timeout.

## Flow

`main()` → `readEnv()` → `buildServer({ env })` → resolve + log the secrets backend → register routes (paths, config, profile, jobs, runs, pipeline) → `server.listen({ port, host })` → emit `READY <port>` on stdout. Routes stream progress via `initSseHeaders` + `writeSseEvent`. Errors thrown inside handlers reach `setErrorHandler`, which returns `envelopeFor(error)` with `statusFor(error)`. On signal, `abortAllActiveRuns()` then `server.close()` (5 s race) → `process.exit`.

## Integration

- Consumes: route modules under [./routes/](desktop/sidecar/src/routes/codemap.md); `ApplicationError` from `@jobhunter/core/errors`; `node:http.ServerResponse` for SSE.
- Consumed by: the Tauri host process, which spawns the sidecar, reads the `READY <port>` line from stdout, and issues HTTP/SSE calls against the bound `127.0.0.1` port.
