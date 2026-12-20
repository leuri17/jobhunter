import type { FastifyInstance } from 'fastify';
import {
  ensureDefaultFilterConfig,
  FilterPreviewService,
  FiltersManagementService,
  RefilterJobsService,
} from '@jobhunter/core/filter';
import { type DatabaseConnection } from '@jobhunter/core/persistence';
import { openDbHandle, createRepositories } from './db-helper.js';

export interface FilterRouteOptions {
  /** Opens the SQLite handle. */
  readonly dbOpener?: () => Promise<DatabaseConnection>;
}

export async function registerFilterRoutes(
  app: FastifyInstance,
  opts: FilterRouteOptions = {},
): Promise<void> {
  const openDb = opts.dbOpener ?? openDbHandle;

  // First-run unblock (issue #307): create the accept-all default
  // filter configuration when none is active. Idempotent — an existing
  // active configuration is returned untouched.
  app.post('/api/filters/default', async () => {
    const handle = await openDb();
    try {
      const result = await ensureDefaultFilterConfig(createRepositories(handle));
      return {
        schemaVersion: 1,
        filter: { id: result.filterConfigVersionId, contentHash: result.contentHash },
        created: result.created,
      };
    } finally {
      handle.close();
    }
  });

  app.get('/api/filters/active', async () => {
    const handle = await openDb();
    try {
      const service = new FiltersManagementService({ repositories: createRepositories(handle) });
      return { schemaVersion: 1, filter: await service.getActive() };
    } finally {
      handle.close();
    }
  });

  app.get('/api/filters/versions', async () => {
    const handle = await openDb();
    try {
      const service = new FiltersManagementService({ repositories: createRepositories(handle) });
      return { schemaVersion: 1, versions: await service.listVersions() };
    } finally {
      handle.close();
    }
  });

  app.put<{ Body: unknown }>('/api/filters/active', async (req) => {
    const handle = await openDb();
    try {
      const service = new FiltersManagementService({ repositories: createRepositories(handle) });
      const result = await service.save(req.body);
      return {
        schemaVersion: 1,
        filter: result.filter,
        invalidatedFilterResults: result.invalidatedFilterResults,
        unchanged: result.kind === 'unchanged',
      };
    } finally {
      handle.close();
    }
  });

  app.post<{ Body: unknown }>('/api/filters/preview', async (req) => {
    const handle = await openDb();
    try {
      const service = new FilterPreviewService({ repositories: createRepositories(handle) });
      return { schemaVersion: 1, preview: await service.preview(req.body) };
    } finally {
      handle.close();
    }
  });

  app.post('/api/filters/refilter', async () => {
    const handle = await openDb();
    try {
      const service = new RefilterJobsService({ repositories: createRepositories(handle) });
      return { schemaVersion: 1, refilter: await service.execute() };
    } finally {
      handle.close();
    }
  });
}
