// Production writes require a fresh, intact backup of production itself.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

export const requireFreshBackup = (file, projectId, maxAgeH = 24) => {
  if (typeof file !== 'string') throw new Error('--commit on production requires --backup=<fresh production backup>.');
  const raw = readFileSync(file, 'utf8');
  const expected = readFileSync(`${file}.sha256`, 'utf8').split(/\s+/)[0];
  if (createHash('sha256').update(raw).digest('hex') !== expected) throw new Error('--backup checksum mismatch.');
  const meta = JSON.parse(raw).meta;
  if (meta?.projectId !== projectId) throw new Error(`--backup is from "${meta?.projectId}", not "${projectId}".`);
  const ageH = (Date.now() - Date.parse(meta.startedAt)) / 3.6e6;
  if (!(ageH < maxAgeH)) throw new Error(`--backup is ${ageH.toFixed(1)} h old; take a fresh backup first.`);
  return { ageH };
};
