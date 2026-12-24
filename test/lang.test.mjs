import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { L, EN } from '../js/lang.js';
import { giveTitles, blankFeats } from '../js/titles.js';

const GREEK = /[\u0370-\u03ff\u1f00-\u1fff]/, read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

// Όλα τα κείμενα ενός αρχείου, με {0} στη θέση των τιμών. tagged: είχε L μπροστά.
function texts(s) {
  const out = []; let i = 0;
  const code = (inner) => {
    while (i < s.length) {
      const c = s[i];
      if (inner && c === '}') return;
      if (c === '{') { i++; code(true); i++; } else if (s.startsWith('//', i)) i = s.indexOf('\n', i); else if (s.startsWith('/*', i)) i = s.indexOf('*/', i) + 2;
      else if (c === "'" || c === '"') { let j = i + 1; while (s[j] !== c) j += s[j] === '\\' ? 2 : 1; out.push({ key: s.slice(i + 1, j), tagged: /\bL\($/.test(s.slice(0, i)) }); i = j + 1; } else if (c === '`') {
        const tagged = /(^|\W)L$/.test(s.slice(Math.max(0, i - 2), i)); let key = '', n = 0; i++;
        while (s[i] !== '`') { if (s.startsWith('${', i)) { i += 2; code(true); i++; key += `{${n++}}`; } else { if (s[i] === '\\') i++; key += s[i++]; } }
        i++; out.push({ key, tagged });
      } else if (c === '/' && /[(,=:!&|?;{}[]\s*$/.test(s.slice(Math.max(0, i - 3), i))) { let j = i + 1, set = false; while (set || s[j] !== '/') { if (s[j] === '\\') j++; else if (s[j] === '[') set = true; else if (s[j] === ']') set = false; j++; } i = j + 1; } else i++;
    }
  };
  code(false);
  return out.filter((t) => GREEK.test(t.key));
}

test('αγγλικά: κάθε κείμενο του κώδικα έχει μετάφραση και κανένα δεν ξεφεύγει', () => {
  let n = 0;
  for (const f of fs.readdirSync(new URL('../js', import.meta.url)).filter((x) => x !== 'lang.js')) for (const t of texts(read(`js/${f}`))) {
    if (f === 'main.js' && t.key === 'Ελληνικά') continue; // το κουμπί της γλώσσας
    n++;
    assert.ok(EN[t.key], `${f}: λείπει «${t.key}»`);
    if (f !== 'titles.js' && f !== 'missions.js') assert.ok(t.tagged, `${f}: χωρίς L «${t.key}»`);
  }
  assert.ok(n > 200, `μόνο ${n}`);
});
test('αγγλικά: και κάθε κείμενο μέσα στις σελίδες', () => {
  for (const f of ['index.html', 'stations.html']) {
    const s = read(f).replace(/<!--[^]*?-->|<style>[^]*?<\/style>|<script[^]*?<\/script>/g, '');
    const all = [...s.replace(/<[^>]*>/g, '\u0001').split('\u0001'), ...[...s.matchAll(/(?:placeholder|aria-label|content)="([^"]*)"/g)].map((m) => m[1])].map((t) => t.trim().replace(/\s+/g, ' ')).filter((t) => GREEK.test(t));
    assert.ok(all.length > 2);
    for (const t of all) assert.ok(EN[t], `${f}: λείπει «${t}»`);
  }
});
test('αγγλικά: οι μεταφράσεις κρατούν τις ίδιες τιμές και δεν έχουν ελληνικά', () => {
  const slots = (t) => (t.match(/\{\d\}/g) ?? []).sort().join();
  for (const [k, v] of Object.entries(EN)) { assert.equal(slots(v), slots(k), k); assert.ok(!GREEK.test(v), v); }
});
test('κείμενο με τιμές, και τίτλοι που μεταφράζονται σε κάθε κινητό', () => {
  assert.equal(L`Γύρος ${3}`, 'Γύρος 3'); assert.equal(L('Γύρος {0}', 3), 'Γύρος 3');
  assert.equal(L`Νικητής: ${'{0}'}`, 'Νικητής: {0}');
  const p = (id, o) => ({ id, kills: 0, deaths: 1, downed: 0, feats: { ...blankFeats(), ...o } }), t = giveTitles([p('a', { rt: 420 }), p('b', { fouls: 1 }), p('c', {})]);
  assert.equal(L(...t.a.why), '0.42″'); assert.equal(L(...t.b.why), '1 φορά πριν το σήμα'); assert.ok(EN[t.c.name] && EN[t.c.why[0]]);
});
