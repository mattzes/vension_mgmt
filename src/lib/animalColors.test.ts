import { test } from 'node:test';
import assert from 'node:assert/strict';
import { animalBadges } from './animalColors.ts';

const a = (id: string, name: string, color: null | 'red' | 'blue' = null) => ({ id, name, color });

test('initials differ for animals starting with the same letter', () => {
  const b = animalBadges([a('1', 'Rehwild'), a('2', 'Rotwild')]);
  assert.equal(b.get('1')!.initials, 'Re');
  assert.equal(b.get('2')!.initials, 'Ro');
  // a clash: the alphabetically first keeps the first two letters
  const c = animalBadges([a('1', 'Rehwild'), a('3', 'Rehbock')]);
  assert.equal(c.get('3')!.initials, 'Re');
  assert.equal(c.get('1')!.initials, 'Rh');
  assert.equal(animalBadges([a('1', 'Wilde Ente')]).get('1')!.initials, 'WE');
});

test('auto colours are distinct and avoid chosen ones', () => {
  const list = [a('1', 'Reh', 'red'), a('2', 'Rot'), a('3', 'Dam'), a('4', 'Schwarz')];
  const b = animalBadges(list);
  assert.equal(b.get('1')!.color, 'red');
  const colors = list.map(x => b.get(x.id)!.color);
  assert.equal(new Set(colors).size, colors.length);
});

test('assignment is stable', () => {
  const list = [a('x', 'Reh'), a('y', 'Rot')];
  assert.deepEqual([...animalBadges(list)], [...animalBadges([...list].reverse())]);
});
