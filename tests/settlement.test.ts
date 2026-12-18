// @ts-ignore Node built-ins are supplied by the existing test runtime.
import test from 'node:test';
// @ts-ignore See above.
import assert from 'node:assert/strict';
// @ts-ignore See above.
import { readFile } from 'node:fs/promises';
import { Settlement, loadSettlement } from '../web/settlement.ts';
import { Convoy } from '../web/convoy.ts';
import { CheckpointSession } from '../web/checkpoint.ts';
import type { Action } from '../web/fixture.ts';

const bytes = await readFile(new URL('../target/wasm32-unknown-unknown/release/deedwake_example_web.wasm', import.meta.url));
async function fresh() {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  return { instance, scene: new Settlement(instance) };
}
function act(scene: Settlement | Convoy | CheckpointSession, ...actions: Action[]) {
  for (const action of actions) assert.equal(scene.act(action), 0);
  return scene.snapshot();
}

test('routine settlement correction preserves the sale and each recipients own knowledge', async () => {
  const { scene } = await fresh();
  assert.equal(scene.snapshot().time, 1);
  assert.equal(scene.snapshot().choices.find(choice => choice.id === 6)?.enabled, false);
  act(scene, 1, 6, 6, 3);
  assert.match(scene.snapshot().dialogue, /ordered rationing at hour 3/);
  const before = scene.snapshot();
  act(scene, 6);
  assert.equal(scene.snapshot().dialogue, before.dialogue);
  assert.deepEqual(scene.snapshot().journal, before.journal);
  assert.match(act(scene, 4).dialogue, /one surcharge sale/);
  act(scene, 6);
  assert.match(act(scene, 3).dialogue, /cancelled rationing.*No grain has been received/);
  assert.match(act(scene, 5).dialogue, /No correction has reached me/);
  act(scene, 6);
  assert.match(act(scene, 5).dialogue, /grain is on the way.*no storehouse delivery notice/);
  act(scene, 6, 6);
  assert.match(act(scene, 3).dialogue, /received at hour 8 and entered stock/);
  assert.match(act(scene, 4).dialogue, /sale remains in my ledger/);
  assert.ok(scene.snapshot().journal.some(entry => /ordered rationing at hour 3/.test(entry)));
  assert.match(act(scene, 5).dialogue, /no storehouse delivery notice/);
});

test('fast correction can prevent rationing but cannot deliver physical grain', async () => {
  const { scene } = await fresh();
  act(scene, 2, 6);
  assert.match(act(scene, 3).dialogue, /No other account has reached me/);
  assert.doesNotMatch(scene.snapshot().dialogue, /driver's report at hour 3/);
  assert.match(act(scene, 5).dialogue, /No convoy message has reached me/);
  act(scene, 6);
  assert.match(act(scene, 5).dialogue, /grain is on the way/);
  act(scene, 6, 6, 6, 6);
  assert.equal(scene.snapshot().time, 7);
  assert.match(act(scene, 3).dialogue, /did not order rationing.*No grain has been received/);
  assert.match(act(scene, 4).dialogue, /no surcharge sale/);
  act(scene, 6);
  assert.match(act(scene, 3).dialogue, /entered stock/);
  assert.equal(scene.snapshot().choices.find(choice => choice.id === 6)?.enabled, false);
  const final = scene.snapshot();
  assert.equal(scene.act(6), 2);
  assert.deepEqual(scene.snapshot(), final);
  assert.equal(scene.act(1), 1);
  assert.equal(scene.act(2), 1);
  assert.equal(act(scene, 0).time, 1);
  assert.ok(scene.snapshot().choices.find(choice => choice.id === 1)?.enabled);
});

test('settlement checkpoints restore pending effects and completed history without crossing scene identities', async () => {
  for (const route of [1, 2] as const) {
    const original = await CheckpointSession.fromBytes(bytes, 'settlement');
    act(original, route, 6, 6, 3);
    for (const suffix of [[6, 4], [6, 3, 5], [6, 6, 6, 3, 4, 5]] as Action[][]) {
      const saved = original.saveCheckpoint();
      const restored = await CheckpointSession.fromBytes(bytes, 'settlement');
      await restored.loadCheckpoint(new Blob([saved]));
      assert.deepEqual(restored.snapshot(), original.snapshot());
      assert.equal(restored.developerTrace(), original.developerTrace());
      assert.deepEqual(act(restored, ...suffix), act(original, ...suffix));
      assert.equal(restored.developerTrace(), original.developerTrace());
    }
    const completed = original.saveCheckpoint();
    act(original, 0);
    await original.loadCheckpoint(new Blob([completed]));
    assert.equal(original.snapshot().time, 8);
    assert.equal(original.act(6), 2);
    const before = original.snapshot();
    const convoy = await CheckpointSession.fromBytes(bytes, 'current');
    await assert.rejects(original.loadCheckpoint(new Blob([convoy.saveCheckpoint()])), /different convoy condition/);
    assert.deepEqual(original.snapshot(), before);
    const otherBefore = convoy.snapshot();
    await assert.rejects(convoy.loadCheckpoint(new Blob([completed])), /different convoy condition/);
    assert.deepEqual(convoy.snapshot(), otherBefore);
    const invalid = { ...JSON.parse(completed), actions: [route, 8] };
    await assert.rejects(original.loadCheckpoint(new Blob([JSON.stringify(invalid)])), /Invalid checkpoint actions/);
    const unsuccessful = { ...JSON.parse(completed), actions: [6] };
    await assert.rejects(original.loadCheckpoint(new Blob([JSON.stringify(unsuccessful)])), /unsuccessful command/);
    assert.deepEqual(original.snapshot(), before);
  }
});

test('additive settlement ABI validates scalar bounds and player reads exclude developer state', async () => {
  const { instance, scene } = await fresh();
  const abi = instance.exports as Record<string, (...args: number[]) => number>;
  const initial = scene.snapshot();
  assert.equal(abi.dw_settlement_act!(99), 1);
  assert.equal(abi.dw_settlement_enabled!(99), 0);
  assert.equal(abi.dw_settlement_len!(99) >>> 0, 0xffff_ffff);
  assert.equal(abi.dw_settlement_byte!(99, 0), 256);
  assert.equal(abi.dw_settlement_byte!(0, -1), 256);
  assert.equal(abi.dw_settlement_byte!(0, abi.dw_settlement_len!(0)), 256);
  assert.deepEqual(scene.snapshot(), initial);
  assert.throws(() => new Settlement({ exports: {} } as WebAssembly.Instance), /Missing or incompatible Wasm export/);
  const reads: number[] = [];
  const wrapped = new Settlement({ exports: {
    ...instance.exports,
    dw_settlement_len: (field: number) => { reads.push(field); return abi.dw_settlement_len!(field); },
  } } as WebAssembly.Instance);
  act(wrapped, 1, 6, 6, 6);
  assert.deepEqual(Object.keys(wrapped.snapshot()).sort(), ['choices', 'dialogue', 'journal', 'time']);
  assert.ok(reads.every(field => field === 0 || field === 1));
  assert.ok(wrapped.developerTrace().length > 0);
  assert.equal(reads.at(-1), 2);
  // The existing convoy capability remains independently initialized at hour zero.
  assert.equal(abi.dw_time!(), 0);
});

test('settlement and convoy commands and resets preserve the other active scene', async () => {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const convoy = new Convoy(instance);
  act(convoy, 1, 6);
  const convoyView = convoy.snapshot(), convoyTrace = convoy.developerTrace();
  const scene = new Settlement(instance);
  act(scene, 2, 6, 3);
  const settlementView = scene.snapshot(), settlementTrace = scene.developerTrace();
  assert.deepEqual(convoy.snapshot(), convoyView);
  assert.equal(convoy.developerTrace(), convoyTrace);
  act(convoy, 0, 1);
  assert.deepEqual(scene.snapshot(), settlementView);
  assert.equal(scene.developerTrace(), settlementTrace);
  const resetConvoy = convoy.snapshot(), resetTrace = convoy.developerTrace();
  act(scene, 0);
  assert.deepEqual(convoy.snapshot(), resetConvoy);
  assert.equal(convoy.developerTrace(), resetTrace);
});

test('the settlement loader uses real Wasm and keeps ordinary and developer entries separate', async () => {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/wasm' }));
  try {
    const scene = await loadSettlement(url);
    assert.equal(scene.snapshot().time, 1);
    assert.match(act(scene, 2, 6, 3).dialogue, /No other account has reached me/);
  } finally {
    URL.revokeObjectURL(url);
  }
  await assert.rejects(loadSettlement('unsupported:convoy.wasm'), /Could not fetch convoy.wasm/);
  await assert.rejects(loadSettlement('data:application/wasm,broken'), /Could not start convoy.wasm/);
  const ordinary = await readFile(new URL('../settlement.html', import.meta.url), 'utf8');
  const developer = await readFile(new URL('../settlement-developer.html', import.meta.url), 'utf8');
  assert.match(ordinary, /data-example="settlement"/);
  assert.doesNotMatch(ordinary, /data-developer/);
  assert.match(developer, /data-example="settlement" data-developer="true"/);
});

test('waiting across arrivals matches hourly execution and checkpoint replay without teaching remote outcomes', async () => {
  for (const route of [1, 2] as const) {
    const hourly = await CheckpointSession.fromBytes(bytes, 'settlement');
    const waiting = await CheckpointSession.fromBytes(bytes, 'settlement');
    for (const scene of [hourly, waiting]) act(scene, route, 6, 6, 3);
    const before = waiting.snapshot();
    const pending = waiting.saveCheckpoint();
    act(hourly, 6, 6, 6, 6, 6);
    const after = act(waiting, 7);
    assert.equal(after.time, 8);
    assert.equal(after.dialogue, before.dialogue);
    assert.deepEqual(after.journal, before.journal);
    assert.deepEqual(after, hourly.snapshot());
    assert.equal(waiting.developerTrace(), hourly.developerTrace());
    const resumed = await CheckpointSession.fromBytes(bytes, 'settlement');
    await resumed.loadCheckpoint(new Blob([pending]));
    assert.deepEqual(act(resumed, 7), after);
    assert.equal(resumed.developerTrace(), waiting.developerTrace());
    const completed = waiting.saveCheckpoint();
    assert.equal(JSON.parse(completed).actions.at(-1), 7);
    act(resumed, 0);
    await resumed.loadCheckpoint(new Blob([completed]));
    assert.deepEqual(resumed.snapshot(), after);
    assert.equal(resumed.act(7), 2);
    assert.deepEqual(resumed.snapshot(), after);
    assert.match(act(resumed, 4).dialogue, route === 1 ? /sale remains/ : /no surcharge sale/);
    assert.match(act(resumed, 3).dialogue, /entered stock/);
  }
  const legacy = await CheckpointSession.fromBytes(bytes, 'current');
  const forged = { ...JSON.parse(legacy.saveCheckpoint()), actions: [7] };
  const before = legacy.snapshot();
  await assert.rejects(legacy.loadCheckpoint(new Blob([JSON.stringify(forged)])), /Invalid checkpoint actions/);
  assert.deepEqual(legacy.snapshot(), before);
});
