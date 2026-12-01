/**
 * SQLite backup scheduler.
 *
 * Backups are written with SQLite's VACUUM INTO, which produces a consistent
 * standalone database even while the server is running. They are kept locally
 * on the data volume and can optionally be copied to OCI Object Storage with
 * the OCI CLI when BACKUP_OCI_BUCKET is configured.
 *
 * The GitHub Actions backup workflow does the off-site upload on a schedule as
 * well, so a lost VM or volume is recoverable even if the optional uploader is
 * not configured on the instance.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { CampusDatabase } from './db';

export interface BackupOptions {
  dataDir: string;
  backupsDir?: string;
  intervalHours?: number;
  retentionDays?: number;
  ociBucket?: string | null;
  ociPrefix?: string;
  runOnStart?: boolean;
  log?: (message: string) => void;
}

function timestamp(date = new Date()): string {
  return date.toISOString().replace(/[:.]/g, '-').replace('T', '_').replace('Z', '');
}

export class BackupService {
  private timer: NodeJS.Timeout | null = null;
  private readonly backupsDir: string;
  private readonly intervalMs: number;
  private readonly retentionMs: number;
  private readonly log: (message: string) => void;

  constructor(
    private db: CampusDatabase,
    private options: BackupOptions,
  ) {
    this.backupsDir =
      options.backupsDir || path.join(options.dataDir, 'backups');
    this.intervalMs = Math.max(1, options.intervalHours ?? 24) * 60 * 60 * 1000;
    this.retentionMs = Math.max(1, options.retentionDays ?? 7) * 24 * 60 * 60 * 1000;
    this.log = options.log ?? ((message) => console.log(`[backup] ${message}`));
  }

  start(): void {
    if (process.env.BACKUP_DISABLED === '1') {
      this.log('disabled by BACKUP_DISABLED=1');
      return;
    }
    fs.mkdirSync(this.backupsDir, { recursive: true });
    if (this.options.runOnStart !== false) {
      const timer = setTimeout(() => void this.runOnce(), 5000);
      timer.unref();
    }
    this.timer = setInterval(() => void this.runOnce(), this.intervalMs);
    this.timer.unref();
    this.log(
      `scheduled every ${Math.round(this.intervalMs / 3_600_000)}h, keeping ${Math.round(
        this.retentionMs / 86_400_000,
      )} days in ${this.backupsDir}`,
    );
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async runOnce(): Promise<string | null> {
    try {
      fs.mkdirSync(this.backupsDir, { recursive: true });
      const name = `campus-${timestamp()}.sqlite`;
      const target = path.join(this.backupsDir, name);
      this.db.backupTo(target);
      this.log(`created ${target} (${Math.round(fs.statSync(target).size / 1024)} KiB)`);
      this.pruneLocal();
      await this.uploadToOci(target, name);
      return target;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.log(`failed: ${message}`);
      return null;
    }
  }

  private pruneLocal(): void {
    const cutoff = Date.now() - this.retentionMs;
    try {
      for (const entry of fs.readdirSync(this.backupsDir)) {
        if (!entry.startsWith('campus-') || !entry.endsWith('.sqlite')) continue;
        const file = path.join(this.backupsDir, entry);
        const stat = fs.statSync(file);
        if (stat.mtimeMs < cutoff) {
          fs.unlinkSync(file);
          this.log(`pruned ${entry}`);
        }
      }
    } catch (err) {
      this.log(`could not prune old backups: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async uploadToOci(file: string, name: string): Promise<void> {
    const bucket = this.options.ociBucket || process.env.BACKUP_OCI_BUCKET?.trim();
    if (!bucket) return;
    const prefix = (this.options.ociPrefix || process.env.BACKUP_OCI_PREFIX || 'ntnu-campus-backups')
      .replace(/^\/+|\/+$/g, '');
    const objectName = `${prefix}/${name}`;
    await new Promise<void>((resolve) => {
      const child = spawn(
        'oci',
        ['os', 'object', 'put', '--bucket-name', bucket, '--file', file, '--name', objectName, '--force'],
        { stdio: 'ignore' },
      );
      child.on('error', (err) => {
        this.log(`OCI upload skipped: ${err.message}`);
        resolve();
      });
      child.on('close', (code) => {
        if (code === 0) this.log(`uploaded ${objectName} to bucket ${bucket}`);
        else this.log(`OCI upload failed with exit code ${code} (local copy kept)`);
        resolve();
      });
    });
  }
}
