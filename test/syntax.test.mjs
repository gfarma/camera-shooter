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
