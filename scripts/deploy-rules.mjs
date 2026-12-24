// Deploys firestore.rules via the Firebase Rules REST API using the admin service account
// (no `firebase login` needed). Saves the currently active rules to backups/ first.
// The Rules API compiles the source when the ruleset is created, so syntax errors abort before release.
// (The adminsdk service account may not call projects:test, so compile-checking happens on create.)
//
// Usage: node --require ./scripts/lib/node26-compat.cjs --env-file=<env> scripts/deploy-rules.mjs [--dry-run]
//        Production additionally requires --yes-production.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { initAdmin, PRODUCTION_PROJECT_ID } from './lib/admin.mjs';

const { app, projectId } = initAdmin();
const dryRun = process.argv.includes('--dry-run');
if (projectId === PRODUCTION_PROJECT_ID && !process.argv.includes('--yes-production')) {
  console.error('✖ Target is PRODUCTION. Re-run with --yes-production to deploy rules there.');
  process.exit(1);
}

const { access_token } = await app.options.credential.getAccessToken();
const api = async (method, path, body) => {
  const res = await fetch(`https://firebaserules.googleapis.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
};

const releaseName = `projects/${projectId}/releases/cloud.firestore`;
console.log(`Target project: ${projectId}`);

// 1. back up the active rules
const current = await api('GET', releaseName);
if (current.ok) {
  const rs = await api('GET', current.json.rulesetName);
  const src = rs.json.source?.files?.map(f => f.content).join('\n') ?? '';
  mkdirSync('backups', { recursive: true, mode: 0o700 });
  const file = `backups/${projectId}_firestore-rules-${new Date().toISOString().replace(/[:.]/g, '-')}.rules`;
  writeFileSync(file, src, { mode: 0o600 });
  console.log(`Active rules backed up: ${file}`);
} else if (current.status === 404) {
  console.log('No active Firestore rules release yet.');
} else {
  console.error('✖ Could not read the active rules:', current.status, JSON.stringify(current.json));
  process.exit(1);
}

// 2. create the ruleset: the API compiles the source and rejects it on syntax errors.
//    A created but unreleased ruleset has no effect.
const source = { files: [{ name: 'firestore.rules', content: readFileSync('firestore.rules', 'utf8') }] };
const created = await api('POST', `projects/${projectId}/rulesets`, { source });
if (!created.ok) {
  console.error('✖ Rules rejected:', created.status, JSON.stringify(created.json, null, 2));
  process.exit(1);
}
console.log(`Rules compile: ${created.json.name}`);
if (dryRun) {
  console.log('Dry run: ruleset created but NOT released.');
  process.exit(0);
}

// 3. point the release at the new ruleset
const release = { name: releaseName, rulesetName: created.json.name };
const updated = current.ok
  ? await api('PATCH', releaseName, { release })
  : await api('POST', `projects/${projectId}/releases`, release);
if (!updated.ok) {
  console.error('✖ Releasing ruleset failed:', updated.status, JSON.stringify(updated.json));
  process.exit(1);
}
console.log(`✔ Deployed ${created.json.name} to ${projectId}.`);
process.exit(0);
