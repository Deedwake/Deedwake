// @ts-ignore Node built-ins are provided by the test runtime; no Node typings dependency.
import test from 'node:test';
// @ts-ignore Node built-ins are provided by the test runtime.
import assert from 'node:assert/strict';
import { updateLiveText } from '../web/live-text.ts';

test('live text mutates only for new dialogue, including after restart', () => {
  const writes: string[] = [];
  let current: string | null = null;
  const region = {
    get textContent() { return current; },
    set textContent(value) {
      current = value;
      if (value !== null) writes.push(value);
    },
  };
  const first = 'At the gate.';
  const advance = 'One fictional hour passes.';
  const outcome = 'The last wagon left without the convoy.';
  for (const value of [first, first, advance, advance, outcome, outcome, first]) {
    updateLiveText(region, value);
  }
  assert.deepEqual(writes, [first, advance, outcome, first]);
});

test('choice labels are written only when their text changes', () => {
  const writes: string[] = [];
  let label = 'Hold the convoy';
  const button = {
    get textContent() { return label; },
    set textContent(value: string) { label = value; writes.push(value); },
  };
  for (const value of ['Hold the convoy', 'Hold the convoy', 'Release the convoy', 'Release the convoy', 'Hold the convoy']) {
    updateLiveText(button, value);
  }
  assert.deepEqual(writes, ['Release the convoy', 'Hold the convoy']);
});
