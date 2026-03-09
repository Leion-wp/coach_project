import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

import initSqlJs from 'sql.js';
import type { Database, SqlJsStatic } from 'sql.js';

import type { ProjectRecord } from './types.js';
import type { ProjectStore } from './project-store.js';

const require = createRequire(import.meta.url);
const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');

export class SqlJsProjectStore implements ProjectStore {
 private readonly dbPath: string;
 private readyPromise?: Promise<void>;
 private sql?: SqlJsStatic;
 private db?: Database;

 constructor(dbPath: string) {
  this.dbPath = dbPath;
 }

 async init() {
  if (!this.readyPromise) {
   this.readyPromise = this.bootstrap();
  }
  await this.readyPromise;
 }

 async listProjects() {
  const db = await this.getDb();
  const statement = db.prepare(
   'SELECT project_id, name, status, updated_at, state_version FROM projects ORDER BY updated_at DESC',
  );
  const projects = [];
  while (statement.step()) {
   const row = statement.getAsObject() as Record<string, unknown>;
   projects.push({
    projectId: String(row.project_id),
    name: String(row.name),
    status: String(row.status) as ProjectRecord['status'],
    updatedAt: String(row.updated_at),
    stateVersion: Number(row.state_version),
   });
  }
  statement.free();
  return projects;
 }

 async latestProjectId() {
  const db = await this.getDb();
  const statement = db.prepare('SELECT project_id FROM projects ORDER BY updated_at DESC LIMIT 1');
  const hasRow = statement.step();
  const projectId = hasRow ? String((statement.getAsObject() as Record<string, unknown>).project_id) : undefined;
  statement.free();
  return projectId;
 }

 async loadProject(projectId: string) {
  const db = await this.getDb();
  const statement = db.prepare('SELECT payload FROM projects WHERE project_id = ?');
  statement.bind([projectId]);
  const hasRow = statement.step();
  const payload = hasRow ? String((statement.getAsObject() as Record<string, unknown>).payload) : undefined;
  statement.free();
  return payload ? (JSON.parse(payload) as ProjectRecord) : undefined;
 }

 async saveProject(project: ProjectRecord) {
  const db = await this.getDb();
  const statement = db.prepare(
   `INSERT INTO projects (project_id, name, status, updated_at, state_version, payload)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(project_id) DO UPDATE SET
      name = excluded.name,
      status = excluded.status,
      updated_at = excluded.updated_at,
      state_version = excluded.state_version,
      payload = excluded.payload`,
  );
  statement.run([
   project.projectId,
   project.name,
   project.status,
   project.updatedAt,
   project.stateVersion,
   JSON.stringify(project),
  ]);
  statement.free();
  this.persist();
  return project;
 }

 async close() {
  if (this.db) {
   this.persist();
   this.db.close();
   this.db = undefined;
  }
 }

 private async bootstrap() {
  mkdirSync(path.dirname(this.dbPath), { recursive: true });
  this.sql = await initSqlJs({
   locateFile: () => wasmPath,
  });
  const fileBuffer = existsSync(this.dbPath) ? readFileSync(this.dbPath) : undefined;
  this.db = fileBuffer ? new this.sql.Database(fileBuffer) : new this.sql.Database();
  this.db.run(
   `CREATE TABLE IF NOT EXISTS projects (
      project_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      state_version INTEGER NOT NULL,
      payload TEXT NOT NULL
    )`,
  );
  if (!fileBuffer) {
   this.persist();
  }
 }

 private async getDb() {
  await this.init();
  if (!this.db) {
   throw new Error('SQLite store is not ready.');
  }
  return this.db;
 }

 private persist() {
  if (!this.db) {
   return;
  }
  writeFileSync(this.dbPath, Buffer.from(this.db.export()));
 }
}
