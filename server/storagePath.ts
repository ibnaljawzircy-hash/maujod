import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function resolveDataDir(): string {
  // Vercel / AWS Lambda mount the deployment bundle read-only; use /tmp there.
  if (process.env.VERCEL === '1' || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    const tmpDir = path.join(os.tmpdir(), 'mawjood-data');
    try {
      if (!fs.existsSync(tmpDir)) {
        fs.mkdirSync(tmpDir, { recursive: true });
      }
    } catch {
      // Fall back to in-memory cache if filesystem is unavailable
    }
    return tmpDir;
  }
  return path.resolve(process.cwd(), 'data');
}

export function safePersistJson(filePath: string, data: unknown): void {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpFile = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpFile, filePath);
  } catch (err) {
    console.error(`Failed to persist ${path.basename(filePath)}:`, err);
  }
}
