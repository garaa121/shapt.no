import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import site from '../dist/server/index.js';

export const origin = 'https://shapt.example';
export const owner = {
  'oai-authenticated-user-email': 'Owner@example.org',
  'oai-authenticated-user-id': 'user-1',
};
export const password = crypto.randomUUID();

export function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../dist/drizzle/0000_admin.sql', import.meta.url), 'utf8'));
  const env = {
    SHAPT_OWNER_EMAIL: 'owner@example.org',
    SHAPT_SECRET: crypto.randomUUID(),
    DB: {
      prepare(sql) {
        const statement = db.prepare(sql);
        let values = [];
        return {
          bind(...args) {
            values = args;
            return this;
          },
          async first() {
            return statement.get(...values) ?? null;
          },
          async run() {
            return statement.run(...values);
          },
        };
      },
    },
  };
  const fetch = (path, options = {}) => site.fetch(new Request(origin + path, options), env);
  const login = (action, value = password, user = owner, overrides = {}) =>
    fetch('/admin/unlock', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', ...user, ...overrides },
      body: JSON.stringify({ action, password: value }),
    });
  return { env, db, fetch, login };
}
