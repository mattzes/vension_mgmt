// Loads the v1 collections either from a JSON backup (backup-firestore.mjs) or from live Firestore.
// Both return the same shape: { projectId, v1: { freezer, item, animalParts } } with tagged JSON values.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { encode } from '../lib/firestore-json.mjs';

export const V1_COLLECTIONS = ['freezer', 'item', 'animalParts'];

export const loadFromBackup = file => {
  const raw = readFileSync(file, 'utf8');
  const shaFile = `${file}.sha256`;
  let checksum = 'not checked (no .sha256 file)';
  try {
    const expected = readFileSync(shaFile, 'utf8').split(/\s+/)[0];
    const actual = createHash('sha256').update(raw).digest('hex');
    if (expected !== actual) throw new Error(`Checksum mismatch for ${file}`);
    checksum = 'ok';
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const backup = JSON.parse(raw);
  const v1 = {};
  for (const col of V1_COLLECTIONS) {
    v1[col] = Object.entries(backup.collections[col] ?? {}).map(([id, d]) => ({
      id,
      data: d.data,
      createTime: d.createTime,
      updateTime: d.updateTime,
    }));
  }
  return { projectId: backup.meta.projectId, takenAt: backup.meta.startedAt, checksum, v1 };
};

export const loadFromFirestore = async db => {
  const v1 = {};
  for (const col of V1_COLLECTIONS) {
    const snap = await db.collection(col).get();
    v1[col] = snap.docs.map(d => ({
      id: d.id,
      data: encode(d.data()),
      createTime: d.createTime?.toDate().toISOString(),
      updateTime: d.updateTime?.toDate().toISOString(),
    }));
  }
  return v1;
};
