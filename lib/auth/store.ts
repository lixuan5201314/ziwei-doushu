import 'server-only';

import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Pool, type PoolClient } from 'pg';
import type { AuthUserRecord, PublicUser, UserRole, UserStatus } from './types';
import { advancedSchema } from './advanced-schema.mjs';
import type { QueryDetails, QueryFeature, QueryRecord, QueryStatus } from './query-types';

type DatabaseRow = Record<string, unknown>;
export type NewSession = { tokenHash: string; expiresAt: string };

export interface SavedChartRecord {
  id: string;
  userId: string;
  label: string;
  birthData: unknown;
  createdAt: string;
  updatedAt: string;
}

const globalForAuth = globalThis as typeof globalThis & {
  ziweiAuthPool?: Pool;
  ziweiAuthSchema?: Promise<void>;
  ziweiAuthSqlite?: DatabaseSync;
};

function databaseUrl() {
  return process.env.DATABASE_URL?.trim() || (process.env.NODE_ENV === 'production' ? '' : 'sqlite:./.data/ziwei.db');
}

function usePostgres() {
  return /^postgres(?:ql)?:\/\//i.test(databaseUrl());
}

function getPool() {
  const url = databaseUrl();
  if (!url) throw new Error('生产环境必须配置 DATABASE_URL');
  if (!globalForAuth.ziweiAuthPool) {
    globalForAuth.ziweiAuthPool = new Pool({
      connectionString: url,
      ssl: process.env.DATABASE_SSL === 'false' ? false : process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined,
      max: 5,
    });
    globalForAuth.ziweiAuthPool.on('error', error => {
      console.error('[auth] idle database connection closed', error.name);
    });
  }
  return globalForAuth.ziweiAuthPool;
}

async function ensurePostgresSchema() {
  if (!globalForAuth.ziweiAuthSchema) {
    globalForAuth.ziweiAuthSchema = getPool().query(`
      CREATE TABLE IF NOT EXISTS auth_users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('user', 'admin')),
        status TEXT NOT NULL CHECK (status IN ('active', 'disabled')),
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL,
        last_login_at TIMESTAMPTZ
      );
      CREATE TABLE IF NOT EXISTS auth_sessions (
        id TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL
      );
      CREATE INDEX IF NOT EXISTS auth_sessions_user_id_idx ON auth_sessions(user_id);
      CREATE INDEX IF NOT EXISTS auth_sessions_expires_at_idx ON auth_sessions(expires_at);
      CREATE TABLE IF NOT EXISTS saved_charts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        birth_data JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL
      );
      CREATE INDEX IF NOT EXISTS saved_charts_user_id_updated_at_idx ON saved_charts(user_id, updated_at DESC);
      ${advancedSchema}
    `).then(() => undefined).catch((error) => {
      globalForAuth.ziweiAuthSchema = undefined;
      throw error;
    });
  }
  await globalForAuth.ziweiAuthSchema;
}

function sqlitePath() {
  const url = databaseUrl();
  if (!url) throw new Error('生产环境必须配置 DATABASE_URL');
  if (!url.startsWith('sqlite:')) throw new Error('DATABASE_URL 必须是 postgresql:// 或 sqlite: 路径');
  const value = url.slice('sqlite:'.length);
  if (!value) throw new Error('SQLite 数据库路径不能为空');
  return path.isAbsolute(value) ? value : path.join(process.cwd(), '.data', path.basename(value));
}

function getSqlite() {
  if (!globalForAuth.ziweiAuthSqlite) {
    const filename = sqlitePath();
    mkdirSync(path.dirname(filename), { recursive: true });
    const db = new DatabaseSync(filename);
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    db.exec(`
      CREATE TABLE IF NOT EXISTS auth_users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('user', 'admin')),
        status TEXT NOT NULL CHECK (status IN ('active', 'disabled')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_login_at TEXT
      );
      CREATE TABLE IF NOT EXISTS auth_sessions (
        id TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS auth_sessions_user_id_idx ON auth_sessions(user_id);
      CREATE INDEX IF NOT EXISTS auth_sessions_expires_at_idx ON auth_sessions(expires_at);
      CREATE TABLE IF NOT EXISTS saved_charts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        birth_data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS saved_charts_user_id_updated_at_idx ON saved_charts(user_id, updated_at DESC);
      ${advancedSchema}
    `);
    globalForAuth.ziweiAuthSqlite = db;
  }
  return globalForAuth.ziweiAuthSqlite;
}

async function postgresTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  await ensurePostgresSchema();
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const value = await work(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

function sqliteTransaction<T>(work: (db: DatabaseSync) => T): T {
  const db = getSqlite();
  db.exec('BEGIN IMMEDIATE');
  try {
    const value = work(db);
    db.exec('COMMIT');
    return value;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function publicUserFromRow(row: DatabaseRow): PublicUser {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    role: row.role as UserRole,
    isSuperAdmin: row.role === 'admin' && Boolean(row.is_super_admin),
    status: row.status as UserStatus,
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
    lastLoginAt: row.last_login_at ? new Date(String(row.last_login_at)).toISOString() : null,
  };
}

function fromRow(row: DatabaseRow): AuthUserRecord {
  return { ...publicUserFromRow(row), passwordHash: String(row.password_hash) };
}

function savedChartFromRow(row: DatabaseRow): SavedChartRecord {
  const rawBirthData = row.birth_data;
  return {
    id: String(row.id),
    userId: String(row.user_id),
    label: String(row.label),
    birthData: typeof rawBirthData === 'string' ? JSON.parse(rawBirthData) : rawBirthData,
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

export async function findUserByEmail(email: string): Promise<AuthUserRecord | null> {
  if (usePostgres()) {
    await ensurePostgresSchema();
    const result = await getPool().query('SELECT * FROM auth_users WHERE email = $1 LIMIT 1', [email]);
    return result.rows[0] ? fromRow(result.rows[0]) : null;
  }
  const row = getSqlite().prepare('SELECT * FROM auth_users WHERE email = ? LIMIT 1').get(email) as DatabaseRow | undefined;
  return row ? fromRow(row) : null;
}

const publicUserColumns = `u.id, u.email, u.name, u.role, u.status, u.created_at, u.updated_at, u.last_login_at,
  EXISTS (SELECT 1 FROM auth_super_admins a WHERE a.user_id = u.id) AS is_super_admin`;

export async function findUserById(id: string): Promise<PublicUser | null> {
  if (usePostgres()) {
    await ensurePostgresSchema();
    const result = await getPool().query(`SELECT ${publicUserColumns} FROM auth_users u WHERE u.id = $1 LIMIT 1`, [id]);
    return result.rows[0] ? publicUserFromRow(result.rows[0]) : null;
  }
  const row = getSqlite().prepare(`SELECT ${publicUserColumns} FROM auth_users u WHERE u.id = ? LIMIT 1`).get(id) as DatabaseRow | undefined;
  return row ? publicUserFromRow(row) : null;
}

// Account creation or credential revalidation and session issuance commit together.
export async function createUser(input: Pick<AuthUserRecord, 'email' | 'name' | 'passwordHash' | 'role'>, session: NewSession): Promise<AuthUserRecord | null> {
  const now = new Date().toISOString();
  const values = [randomUUID(), input.email, input.name, input.passwordHash, input.role, now];
  const insert = 'INSERT INTO auth_users (id, email, name, password_hash, role, status, created_at, updated_at)';
  const conflict = 'ON CONFLICT (email) DO NOTHING RETURNING *';
  if (usePostgres()) {
    await ensurePostgresSchema();
    const result = await getPool().query(
      `WITH account AS (${insert} VALUES ($1,$2,$3,$4,$5,'active',$6,$6) ${conflict}),
       issued AS (INSERT INTO auth_sessions (id,token_hash,user_id,expires_at,created_at)
         SELECT $7, $8, id, $9, $6 FROM account)
       SELECT * FROM account`,
      [...values, randomUUID(), session.tokenHash, session.expiresAt],
    );
    return result.rows[0] ? fromRow(result.rows[0]) : null;
  }
  return sqliteTransaction(db => {
    const row = db.prepare(`${insert} VALUES (?,?,?,?,?,'active',?,?) ${conflict}`).get(...values, now) as DatabaseRow | undefined;
    if (!row) return null;
    insertSqliteSession(db, String(row.id), session, now);
    return fromRow(row);
  });
}

function insertSqliteSession(db: DatabaseSync, userId: string, session: NewSession, now: string) {
  db.prepare('INSERT INTO auth_sessions (id,token_hash,user_id,expires_at,created_at) VALUES (?,?,?,?,?)')
    .run(randomUUID(), session.tokenHash, userId, session.expiresAt, now);
}

export async function createSession(user: AuthUserRecord, session: NewSession): Promise<AuthUserRecord | null> {
  const now = new Date().toISOString();
  // The conditional UPDATE serializes login with a password reset or account suspension.
  if (usePostgres()) {
    await ensurePostgresSchema();
    const result = await getPool().query(
      `WITH account AS (
         UPDATE auth_users SET last_login_at = $1, updated_at = $1
         WHERE id = $2 AND password_hash = $3 AND status = 'active' RETURNING *
       ), expired AS (DELETE FROM auth_sessions WHERE expires_at <= NOW()),
       issued AS (INSERT INTO auth_sessions (id,token_hash,user_id,expires_at,created_at)
         SELECT $4, $5, id, $6, $1 FROM account)
       SELECT * FROM account`,
      [now, user.id, user.passwordHash, randomUUID(), session.tokenHash, session.expiresAt],
    );
    return result.rows[0] ? fromRow(result.rows[0]) : null;
  }
  return sqliteTransaction(db => {
    const row = db.prepare(`UPDATE auth_users SET last_login_at = ?, updated_at = ?
      WHERE id = ? AND password_hash = ? AND status = 'active' RETURNING *`)
      .get(now, now, user.id, user.passwordHash) as DatabaseRow | undefined;
    if (!row) return null;
    db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').run(now);
    insertSqliteSession(db, user.id, session, now);
    return fromRow(row);
  });
}

export async function findUserBySessionHash(tokenHash: string): Promise<PublicUser | null> {
  const select = `SELECT ${publicUserColumns} FROM auth_sessions s JOIN auth_users u ON u.id = s.user_id WHERE u.status = 'active'`;
  if (usePostgres()) {
    await ensurePostgresSchema();
    const result = await getPool().query(`${select} AND s.token_hash = $1 AND s.expires_at > NOW() LIMIT 1`, [tokenHash]);
    return result.rows[0] ? publicUserFromRow(result.rows[0]) : null;
  }
  const row = getSqlite().prepare(`${select} AND s.token_hash = ? AND s.expires_at > ? LIMIT 1`).get(tokenHash, new Date().toISOString()) as DatabaseRow | undefined;
  return row ? publicUserFromRow(row) : null;
}

export async function deleteSession(tokenHash: string) {
  if (usePostgres()) {
    await ensurePostgresSchema();
    await getPool().query('DELETE FROM auth_sessions WHERE token_hash = $1', [tokenHash]);
    return;
  }
  getSqlite().prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(tokenHash);
}

export async function listUsers(search = ''): Promise<PublicUser[]> {
  const select = `SELECT ${publicUserColumns} FROM auth_users u`;
  const order = 'ORDER BY u.created_at DESC, u.id DESC LIMIT 500';
  const query = search.toLowerCase();
  if (usePostgres()) {
    await ensurePostgresSchema();
    const result = await getPool().query(`${select} WHERE POSITION($1 IN LOWER(u.email)) > 0 OR POSITION($1 IN LOWER(u.name)) > 0 ${order}`, [query]);
    return result.rows.map(publicUserFromRow);
  }
  const rows = getSqlite().prepare(`${select} WHERE INSTR(LOWER(u.email), ?) > 0 OR INSTR(LOWER(u.name), ?) > 0 ${order}`).all(query, query) as DatabaseRow[];
  return rows.map(publicUserFromRow);
}

const protectedAccount = 'NOT EXISTS (SELECT 1 FROM auth_super_admins a WHERE a.user_id = auth_users.id)';

type AccountChanges = Partial<Pick<AuthUserRecord, 'name' | 'role' | 'status' | 'passwordHash'>>;

export async function updateUserByAdmin(id: string, changes: AccountChanges, allowOwnerSelfEdit = false): Promise<AuthUserRecord | null> {
  const values = [changes.name ?? null, changes.role ?? null, changes.status ?? null, changes.passwordHash ?? null, new Date().toISOString(), id];
  const revoke = changes.passwordHash !== undefined || changes.status === 'disabled';
  if (usePostgres()) {
    const update = async (client: PoolClient | Pool) => {
      const result = await client.query(
        `UPDATE auth_users SET name=COALESCE($1,name), role=COALESCE($2,role), status=COALESCE($3,status),
           password_hash=COALESCE($4,password_hash), updated_at=$5
         WHERE id=$6 AND ($7 OR ${protectedAccount}) RETURNING *`,
        [...values, allowOwnerSelfEdit],
      );
      if (!result.rows[0]) return null;
      if (revoke) await client.query('DELETE FROM auth_sessions WHERE user_id=$1', [id]);
      return { ...fromRow(result.rows[0]), isSuperAdmin: allowOwnerSelfEdit };
    };
    if (revoke) return postgresTransaction(update);
    await ensurePostgresSchema();
    return update(getPool());
  }
  return sqliteTransaction(db => {
    const row = db.prepare(
      `UPDATE auth_users SET name=COALESCE(?,name), role=COALESCE(?,role), status=COALESCE(?,status),
         password_hash=COALESCE(?,password_hash), updated_at=?
       WHERE id=? AND (? OR ${protectedAccount}) RETURNING *`,
    ).get(...values, Number(allowOwnerSelfEdit)) as DatabaseRow | undefined;
    if (!row) return null;
    if (revoke) db.prepare('DELETE FROM auth_sessions WHERE user_id=?').run(id);
    return { ...fromRow(row), isSuperAdmin: allowOwnerSelfEdit };
  });
}

export async function listSavedCharts(userId: string): Promise<SavedChartRecord[]> {
  if (usePostgres()) {
    await ensurePostgresSchema();
    const result = await getPool().query(
      'SELECT * FROM saved_charts WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 50',
      [userId],
    );
    return result.rows.map(savedChartFromRow);
  }
  const rows = getSqlite().prepare('SELECT * FROM saved_charts WHERE user_id=? ORDER BY updated_at DESC LIMIT 50').all(userId) as DatabaseRow[];
  return rows.map(savedChartFromRow);
}

export async function createSavedChart(userId: string, label: string, birthData: unknown): Promise<SavedChartRecord | null> {
  const now = new Date().toISOString();
  const values = [randomUUID(), userId, label, JSON.stringify(birthData), now];
  const insert = 'INSERT INTO saved_charts (id, user_id, label, birth_data, created_at, updated_at)';
  if (usePostgres()) {
    return postgresTransaction(async client => {
      // Acquire the account lock before taking the count statement's snapshot.
      await client.query('SELECT id FROM auth_users WHERE id = $1 FOR UPDATE', [userId]);
      const result = await client.query(
        `${insert} SELECT $1, $2, $3, $4::jsonb, $5, $5
         WHERE (SELECT COUNT(*) FROM saved_charts WHERE user_id = $2) < 50 RETURNING *`,
        values,
      );
      return result.rows[0] ? savedChartFromRow(result.rows[0]) : null;
    });
  }
  const row = getSqlite().prepare(
    `${insert} SELECT ?, ?, ?, ?, ?, ?
     WHERE (SELECT COUNT(*) FROM saved_charts WHERE user_id = ?) < 50 RETURNING *`,
  ).get(...values, now, userId) as DatabaseRow | undefined;
  return row ? savedChartFromRow(row) : null;
}

export async function deleteSavedChart(userId: string, id: string): Promise<boolean> {
  if (usePostgres()) {
    await ensurePostgresSchema();
    const result = await getPool().query('DELETE FROM saved_charts WHERE id=$1 AND user_id=$2', [id, userId]);
    return Boolean(result.rowCount);
  }
  const result = getSqlite().prepare('DELETE FROM saved_charts WHERE id=? AND user_id=?').run(id, userId);
  return Number(result.changes) > 0;
}

const queryRetentionDays = 30;

function queryCutoff() {
  return new Date(Date.now() - queryRetentionDays * 86400_000).toISOString();
}

const queryRecordColumns = 'q.id, u.email, q.feature, q.status, q.created_at, q.details IS NOT NULL AS has_details';

function queryRecordFromRow(row: DatabaseRow): QueryRecord {
  return {
    id: String(row.id),
    email: String(row.email),
    feature: row.feature as QueryFeature,
    status: row.status as QueryStatus,
    createdAt: String(row.created_at),
    hasDetails: Boolean(row.has_details),
  };
}

export async function createQueryRecord(userId: string, feature: QueryFeature, status: QueryStatus, details?: QueryDetails) {
  const values = [randomUUID(), userId, feature, status, new Date().toISOString(), details ? JSON.stringify(details) : null];
  if (usePostgres()) {
    await ensurePostgresSchema();
    await getPool().query(
      `WITH expired AS (DELETE FROM query_records WHERE created_at < $7)
       INSERT INTO query_records (id, user_id, feature, status, created_at, details) VALUES ($1,$2,$3,$4,$5,$6)`,
      [...values, queryCutoff()],
    );
    return;
  }
  sqliteTransaction(db => {
    db.prepare('INSERT INTO query_records (id, user_id, feature, status, created_at, details) VALUES (?,?,?,?,?,?)').run(...values);
    db.prepare('DELETE FROM query_records WHERE created_at < ?').run(queryCutoff());
  });
}

export async function listQueryRecords(search: string, page: number) {
  const pageSize = 30;
  const offset = (page - 1) * pageSize;
  const values = [queryCutoff(), search.toLowerCase(), pageSize + 1, offset];
  const from = 'FROM query_records q JOIN auth_users u ON u.id = q.user_id';
  const order = 'ORDER BY q.created_at DESC, q.id DESC';
  let rows: DatabaseRow[];
  if (usePostgres()) {
    await ensurePostgresSchema();
    const result = await getPool().query(
      `SELECT ${queryRecordColumns} ${from} WHERE q.created_at >= $1 AND POSITION($2 IN LOWER(u.email)) > 0 ${order} LIMIT $3 OFFSET $4`,
      values,
    );
    rows = result.rows;
  } else {
    rows = getSqlite().prepare(
      `SELECT ${queryRecordColumns} ${from} WHERE q.created_at >= ? AND INSTR(LOWER(u.email), ?) > 0 ${order} LIMIT ? OFFSET ?`,
    ).all(...values) as DatabaseRow[];
  }
  return { records: rows.slice(0, pageSize).map(queryRecordFromRow), hasNextPage: rows.length > pageSize };
}

export async function getQueryRecord(id: string): Promise<(QueryRecord & { details: QueryDetails | null }) | null> {
  const sql = `SELECT ${queryRecordColumns}, q.details FROM query_records q JOIN auth_users u ON u.id = q.user_id`;
  const cutoff = queryCutoff();
  let row: DatabaseRow | undefined;
  if (usePostgres()) {
    await ensurePostgresSchema();
    row = (await getPool().query(`${sql} WHERE q.id = $1 AND q.created_at >= $2`, [id, cutoff])).rows[0];
  } else {
    row = getSqlite().prepare(`${sql} WHERE q.id = ? AND q.created_at >= ?`).get(id, cutoff) as DatabaseRow | undefined;
  }
  return row ? { ...queryRecordFromRow(row), details: typeof row.details === 'string' ? JSON.parse(row.details) as QueryDetails : null } : null;
}
