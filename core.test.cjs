const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const C = require('./core.js');

test('TXT: BOM, Windows / Mac line endings, whitespace and blank rows', () => {
  assert.deepEqual(C.parseEntries('\uFEFF  Sofia \r\n\r\nLuca\rGiulia\n  \nEmma 🌻'), ['Sofia', 'Luca', 'Giulia', 'Emma 🌻']);
  assert.deepEqual(C.parseEntries(' \n\t'), []);
});

test('repeated entries stay distinct; markup stays plain text', () => {
  assert.deepEqual(C.parseEntries('Sofia\nSofia\n<b>Emma</b>'), ['Sofia', 'Sofia', '<b>Emma</b>']);
});

test('lists and labels are validated without silently dropping data', () => {
  assert.equal(C.validateEntries(Array(300).fill('Nome')), '');
  assert.match(C.validateEntries(Array(301).fill('Nome')), /301/);
  assert.equal(C.validateEntries(['a'.repeat(180)]), '');
  assert.match(C.validateEntries(['a'.repeat(181)]), /180/);
});

test('every winning sector lands under the top pointer, including wraparound', () => {
  for (const count of [2, 3, 7, 8, 24, 50, 100, 299, 300]) {
    for (let index = 0; index < count; index++) {
      for (const current of [0, .001, 3.14, 6.28, 140.4]) {
        for (const offset of [.2, .5, .799999]) {
          const target = C.targetRotation(current, index, count, offset);
          // Independently derive which original sector crosses the fixed 12 o'clock marker.
          const pointerAngle = ((-target % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          assert.equal(Math.floor(pointerAngle / (Math.PI * 2 / count)), index);
          assert.ok(target - current >= 7 * Math.PI * 2 - 1e-10);
        }
      }
    }
  }
});

test('rejection sampling discards biased random values and covers every index', () => {
  const sequence = [4294967295, 4294967294, 0, 1, 2];
  let draws = 0;
  const context = { crypto: { getRandomValues(a) { a[0] = sequence[draws++]; } } };
  vm.runInNewContext(fs.readFileSync(require.resolve('./core.js'), 'utf8'), context);
  assert.equal(context.WheelCore.randomIndex(3), 2);
  assert.equal(draws, 2); // 2^32 - 1 must be rejected when the list length is 3.
  assert.equal(context.WheelCore.randomIndex(3), 0);
  assert.equal(context.WheelCore.randomIndex(3), 1);
  assert.equal(context.WheelCore.randomIndex(3), 2);
});

test('shuffle preserves every original occurrence and never mutates the input', () => {
  const input = ['Alice', 'Alice', 'Giulia', 'Luca', 'Emma'];
  const result = C.shuffled(input);
  assert.notEqual(result, input);
  assert.deepEqual(input, ['Alice', 'Alice', 'Giulia', 'Luca', 'Emma']);
  assert.deepEqual(result.slice().sort(), input.slice().sort());
});

test('invalid random selection sizes are rejected', () => {
  for (const n of [0, -1, 1.5, 301, NaN]) assert.throws(() => C.randomIndex(n), RangeError);
  assert.equal(C.randomIndex(1), 0);
});
