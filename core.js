/* Shared, dependency-free logic; classic script also works with file://. */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2;
  const MAX_ENTRIES = 300;
  const MAX_LABEL = 180;
  function parseEntries(text) {
    return String(text).replace(/^\uFEFF/, '').split(/\r\n|\n|\r/).map(s => s.trim()).filter(Boolean);
  }
  function validateEntries(entries) {
    if (entries.length > MAX_ENTRIES) return `La ruota ospita fino a ${MAX_ENTRIES} voci. Nella lista ce ne sono ${entries.length}.`;
    if (entries.some(s => s.length > MAX_LABEL)) return `Una voce supera i ${MAX_LABEL} caratteri. Accorciala per metterla nella ruota.`;
    return '';
  }
  function randomUnit() {
    if (!root.crypto?.getRandomValues) throw new Error('Il browser non supporta l’estrazione sicura. Apri la pagina in un browser aggiornato.');
    const data = new Uint32Array(1);
    root.crypto.getRandomValues(data);
    return data[0] / 0x100000000;
  }
  // Rejection sampling avoids modulo bias, including for non-power-of-two counts.
  function randomIndex(count) {
    if (!Number.isInteger(count) || count < 1 || count > MAX_ENTRIES) throw new RangeError('Numero di voci non valido.');
    const data = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / count) * count;
    do { root.crypto.getRandomValues(data); } while (data[0] >= limit);
    return data[0] % count;
  }
  function normalize(angle) { return ((angle % TAU) + TAU) % TAU; }
  function indexAtPointer(rotation, count) { return Math.min(count - 1, Math.floor(normalize(-rotation) / (TAU / count))); }
  function targetRotation(current, index, count, offset, turns = 7) {
    const target = normalize(-(index + offset) * TAU / count);
    return current + turns * TAU + normalize(target - normalize(current));
  }
  function shuffled(entries) {
    const result = entries.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = randomIndex(i + 1);
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  const api = { TAU, MAX_ENTRIES, MAX_LABEL, parseEntries, validateEntries, randomUnit, randomIndex, normalize, indexAtPointer, targetRotation, shuffled };
  root.WheelCore = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
