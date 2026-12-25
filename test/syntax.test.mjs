import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';

// Τα περισσότερα αρχεία θέλουν browser και δεν τα φορτώνει κανένα άλλο τεστ. Εδώ διαβάζονται όλα, όπως θα τα διαβάσει ο browser.
test('κάθε αρχείο του js/ διαβάζεται χωρίς συντακτικό λάθος', async () => {
  const dir = new URL('../js/', import.meta.url);
  await Promise.all(fs.readdirSync(dir).map(async (f) => {
    const run = promisify(execFile)(process.execPath, ['--input-type=module', '--check']);
    run.child.stdin.end(fs.readFileSync(new URL(f, dir)));
    await run.catch((e) => assert.fail(`${f}: ${e.stderr.split('\n').slice(0, 5).join(' ')}`));
  }));
});

test('καμία αποθήκευση με όνομα που το Safari κρατά για μέθοδο του Storage', () => {
  for (const f of fs.readdirSync(new URL('../js', import.meta.url))) assert.doesNotMatch(fs.readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, ''), /Storage\.(key|length|clear|constructor|toString|valueOf)\b(?!\()/, f);
});

test('το μενού και ο κώδικας λένε την ίδια έκδοση, αλλιώς η σελίδα θα ξαναφορτώνει άδικα', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.equal(/id="version"[^>]*>(v\d+)</.exec(read('index.html'))[1], /const VERSION = '(v\d+)'/.exec(read('js/main.js'))[1]);
});
