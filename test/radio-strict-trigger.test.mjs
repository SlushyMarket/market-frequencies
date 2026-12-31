import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const workflow = fs.readFileSync(new URL('../.github/workflows/daily-radio-publish.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const step = name => workflow.split(/\n(?=      - )/).find(s => s.includes(`- name: ${name}\n`));

test('strict mode is opt in and only a manual or API start can ask for it', () => {
  const [, input] = workflow.match(/\n      require_approved_handoff:\n((?:        .*\n)+)/);
  assert.match(input, /type: boolean/);
  assert.match(input, /default: false/);
  // Taken from the input alone. Schedules and pushes have no inputs, so the value stays empty there.
  const uses = workflow.split('\n').filter(l => l.includes('SLUSHY_EDITORIAL_STRICT:'));
  assert.deepEqual(uses.map(l => l.trim()), ['SLUSHY_EDITORIAL_STRICT: ${{ inputs.require_approved_handoff }}']);
});

test('strict mode stops when the checked out publisher does not know it', () => {
  const run = step('Generate and validate batch');
  const guard = run.indexOf('! grep -q SLUSHY_EDITORIAL_STRICT editorial/daily_radio.py');
  assert.ok(guard > 0 && run.indexOf('exit 1') > guard && run.indexOf('\n          python editorial/daily_radio.py') > run.indexOf('exit 1'));
});

test('a stopped run can neither publish nor sync', () => {
  assert.match(step('Publish complete batch in one commit'), /\n        if: steps\.gate\.outputs\.publish == 'true'\n/);
  assert.match(step('Sync validated radio batch to production branch'), /\n        if: steps\.gate\.outputs\.sync == 'true' && success\(\)\n/);
  assert.doesNotMatch(step('Generate and validate batch'), /continue-on-error/);
});

test('a direct trigger cannot cancel a waiting daily run', () => {
  const [, block] = workflow.match(/\nconcurrency:\n((?:  .*\n)+)/);
  assert.match(block, /^  cancel-in-progress: false$/m);
  assert.match(block, /^  queue: max$/m);
});
