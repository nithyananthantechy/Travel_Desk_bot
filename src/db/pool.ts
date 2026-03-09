import { Pool } from 'pg';
import { config } from '../config';
import { logger } from '../utils/logger';

export const pool = new Pool({
  host: config.db.host,
  port: config.db.port,
  database: config.db.database,
  user: config.db.user,
  password: config.db.password,
  ssl: config.db.ssl ? { rejectUnauthorized: false } : false,
  max: 20,
  idleTimeoutMillis: 30000,
});

pool.on('error', (err: Error) => logger.error('DB pool error', { error: err.message }));

export async function query<T = unknown>(
  text: string,
  params?: unknown[]
): Promise<{ rows: T[]; rowCount: number }> {
  const start = Date.now();
  try {
    const res = await pool.query(text, params);
    const duration = Date.now() - start;
    if (duration > 1000) {
      logger.warn('Slow query', { text: text.slice(0, 80), duration });
    }
    return { rows: (res.rows as T[]), rowCount: res.rowCount ?? 0 };
  } catch (e) {
    logger.error('Query error', { text: text.slice(0, 80), error: (e as Error).message });
    throw e;
  }
}
