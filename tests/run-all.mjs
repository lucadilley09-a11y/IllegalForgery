// Runs the main test files one after another and prints a short pass/fail list.
// Needs: `npm run build` in the repo root first (the tests serve docs/), and Chrome (set CHROME_PATH if it is not at /usr/bin/google-chrome).
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
mkdirSync('out', { recursive: true });
const list = (process.argv.slice(2).length ? process.argv.slice(2) : ['test', 'maps', 'aisoak', 'guard', 'solo', 'ai', 'score', 'steal', 'cans', 'lobby', 'lobby2', 'walk', 'turn', 'peakclimb']);
let bad = 0;
for (const name of list) {
  const r = spawnSync(process.execPath, [`${name}.mjs`], { encoding: 'utf8', timeout: 280000 });
  const out = (r.stdout || '') + (r.stderr || '');
  const failed = r.status !== 0 || /\bFAIL\b/.test(out) || /errors: (?!none)/.test(out) || /Page problems: (?!none)/.test(out);
  console.log((failed ? 'FAIL ' : 'ok   ') + name);
  if (failed) { bad++; console.log(out.split('\n').slice(-8).join('\n')); }
}
console.log(bad ? `${bad} failing (guard and cans are known to be flaky: rerun them once)` : 'all passing');
process.exit(bad ? 1 : 0);
