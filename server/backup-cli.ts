/**
 * Standalone backup command used by the scheduled GitHub Actions job.
 *
 * Usage:
 *   bun run server/backup-cli.ts --db /data/campus.sqlite --out /data/backups/campus.sqlite
 */

import fs from 'node:fs';
import path from 'node:path';
import { CampusDatabase } from './db.ts';

function readArg(name: string, fallback: string): string {
  const index = process.argv.indexOf(name);
  if (index !== -1 && process.argv[index + 1]) return process.argv[index + 1];
  return fallback;
}

const dataDir = process.env.DATA_DIR?.trim() || path.join(process.cwd(), 'data');
const dbPath = readArg('--db', path.join(dataDir, 'campus.sqlite'));
const outPath = readArg(
  '--out',
  path.join(dataDir, 'backups', `campus-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`),
);

fs.mkdirSync(path.dirname(outPath), { recursive: true });
const database = new CampusDatabase(dbPath);
try {
  database.backupTo(outPath);
  console.log(outPath);
} finally {
  database.close();
}
