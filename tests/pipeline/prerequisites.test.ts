import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';

import { runMigrations } from '../../src/persistence/migrations.js';
import {
  createDatabaseConnection,
  type DatabaseConnection,
} from '../../src/persistence/connection.js';
import { createRepositories, type Repositories } from '../../src/persistence/repositories/index.js';
import { assertPipelinePrerequisites } from '../../src/pipeline/prerequisites.js';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');

describe('assertPipelinePrerequisites', () => {
  let connection: DatabaseConnection;
  let repositories: Repositories;

  beforeEach(async () => {
    connection = createDatabaseConnection(':memory:');
    runMigrations(connection, { migrationsFolder: resolve(REPO_ROOT, 'drizzle') });
    repositories = createRepositories(connection);

    const sourceId = await repositories.profileSources.insert({
      sourceType: 'pdf',
      originalFilename: 'source.pdf',
      originalAbsolutePath: '/tmp/source.pdf',
      storedPath: '/opt/source.pdf',
      mimeType: 'application/pdf',
      fileSize: 100,
      sha256: 'a'.repeat(64),
      importTimestamp: '2026-12-20T08:00:00.000Z',
      textExtractionStatus: 'success',
    });
    await repositories.profileVersions.insert({
      status: 'approved',
      schemaVersion: 1,
      contentHash: 'profile-hash',
      extractionFingerprint: 'fp_profile_1',
      sourceIds: [sourceId],
      profileJson: {},
      createdAt: '2026-12-20T08:00:00.000Z',
      updatedAt: '2026-12-20T08:00:00.000Z',
      active: true,
    });
  });

  afterEach(() => {
    connection.close();
  });

  it('points a missing filter configuration at the Filters page', async () => {
    await expect(assertPipelinePrerequisites(repositories)).rejects.toMatchObject({
      code: 'no_active_filter',
      message: expect.stringContaining('Filters page'),
    });
  });

  it('does not mention the issue tracker or first-run setup', async () => {
    const error = await assertPipelinePrerequisites(repositories).catch(
      (caught: unknown) => caught,
    );

    expect((error as Error).message).not.toContain('#301');
    expect((error as Error).message).not.toContain('first-run setup');
  });
});
