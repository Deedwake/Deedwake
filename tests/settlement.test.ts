// @ts-ignore Node built-ins are supplied by the existing test runtime.
import test from 'node:test';
// @ts-ignore See above.
import assert from 'node:assert/strict';
// @ts-ignore See above.
import { readFile } from 'node:fs/promises';
import { Settlement, loadSettlement } from '../web/settlement.ts';
import { Convoy } from '../web/convoy.ts';
import { ConfiguredConvoy } from '../web/configured.ts';
import { StudyConvoy } from '../web/study.ts';
import { Repair } from '../web/repair.ts';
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
    const invalid = { ...JSON.parse(completed), actions: [route, 11] };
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

test('Mara accepts an explanation only after her own correction, then recalls it without delivery knowledge', async () => {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/wasm' }));
  try {
    for (const [route, arrival] of [[1, 6], [2, 3]] as const) {
      const scene = await loadSettlement(url);
      act(scene, route, 8);
      assert.match(scene.snapshot().dialogue, /cannot accept it on your word alone/);
      const refused = scene.snapshot();
      const trace = scene.developerTrace();
      act(scene, 8);
      assert.deepEqual(scene.snapshot(), refused);
      assert.equal(scene.developerTrace(), trace);
      while (scene.snapshot().time < arrival - 1) act(scene, 6);
      act(scene, 8);
      assert.match(scene.snapshot().dialogue, /have not received the witness's correction/);
      const beforeReceipt = scene.snapshot();
      act(scene, 6);
      assert.equal(scene.snapshot().dialogue, beforeReceipt.dialogue);
      assert.deepEqual(scene.snapshot().journal, beforeReceipt.journal);
      assert.equal(scene.snapshot().choices.find(choice => choice.id === 8)?.enabled, true);
      const accepted = act(scene, 8);
      assert.equal(accepted.time, arrival);
      assert.match(accepted.dialogue, /I accept your explanation.*no storehouse delivery notice/);
      assert.equal(accepted.choices.find(choice => choice.id === 8)?.enabled, false);
      assert.equal(scene.act(8), 1);
      assert.deepEqual(scene.snapshot(), accepted);
      act(scene, 7, 5);
      assert.match(scene.snapshot().dialogue, /I accepted your explanation.*no storehouse delivery notice/);
      assert.match(act(scene, 4).dialogue, route === 1 ? /sale remains/ : /no surcharge sale/);
      assert.match(act(scene, 3).dialogue, /entered stock/);
      assert.ok(scene.snapshot().journal.some(entry => /cannot accept it on your word alone/.test(entry)));
      assert.equal(act(scene, 0).choices.find(choice => choice.id === 8)?.enabled, true);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
});

test('pending explanation and confirmed acceptance replay once and preserve prior refusal and sale history', async () => {
  for (const [route, arrival] of [[1, 6], [2, 3]] as const) {
    const original = await CheckpointSession.fromBytes(bytes, 'settlement');
    act(original, route, 8);
    while (original.snapshot().time < arrival - 1) act(original, 6);
    act(original, 4);
    const pending = original.saveCheckpoint();
    const restored = await CheckpointSession.fromBytes(bytes, 'settlement');
    await restored.loadCheckpoint(new Blob([pending]));
    assert.deepEqual(restored.snapshot(), original.snapshot());
    for (const session of [original, restored]) act(session, 6, 8);
    assert.deepEqual(restored.snapshot(), original.snapshot());
    assert.equal(restored.developerTrace(), original.developerTrace());
    const accepted = original.saveCheckpoint();
    const atAcceptance = original.snapshot();
    act(restored, 0);
    await restored.loadCheckpoint(new Blob([accepted]));
    assert.deepEqual(restored.snapshot(), atAcceptance);
    assert.equal(restored.act(8), 1);
    assert.deepEqual(restored.snapshot(), atAcceptance);
    for (const session of [original, restored]) act(session, 7, 5);
    assert.deepEqual(restored.snapshot(), original.snapshot());
    assert.equal(restored.developerTrace(), original.developerTrace());
    assert.ok(restored.snapshot().journal.some(entry => /cannot accept it on your word alone/.test(entry)));
    assert.ok(restored.snapshot().journal.some(entry => route === 1 ? /one surcharge sale/.test(entry) : /no surcharge sale/.test(entry)));
    const completed = original.saveCheckpoint();
    act(restored, 0);
    await restored.loadCheckpoint(new Blob([completed]));
    assert.deepEqual(restored.snapshot(), original.snapshot());
    const before = restored.snapshot(), trace = restored.developerTrace();
    const duplicate = { ...JSON.parse(completed), actions: [...JSON.parse(completed).actions, 8] };
    await assert.rejects(restored.loadCheckpoint(new Blob([JSON.stringify(duplicate)])), /unsuccessful command/);
    assert.deepEqual(restored.snapshot(), before);
    assert.equal(restored.developerTrace(), trace);
  }
});

test('new settlement choices do not expand legacy fixture or checkpoint command bounds', async () => {
  for (const condition of ['current', 'control', 'dispatch'] as const) {
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const scene = new Convoy(instance, condition);
    const before = scene.snapshot();
    const session = await CheckpointSession.fromBytes(bytes, condition);
    for (const action of [8, 9, 10] as const) {
      assert.throws(() => scene.act(action), /Invalid Wasm action/);
      assert.deepEqual(scene.snapshot(), before);
      const forged = { ...JSON.parse(session.saveCheckpoint()), actions: [action] };
      await assert.rejects(session.loadCheckpoint(new Blob([JSON.stringify(forged)])), /Invalid checkpoint actions/);
      assert.deepEqual(session.snapshot(), before);
    }
  }
  for (const create of [
    (instance: WebAssembly.Instance) => new ConfiguredConvoy(instance),
    (instance: WebAssembly.Instance) => new StudyConvoy(instance, 'incomplete-scheduled'),
  ]) {
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const scene = create(instance);
    const before = scene.snapshot();
    for (const action of [8, 9, 10] as const) assert.throws(() => scene.act(action), /Invalid Wasm action/);
    assert.deepEqual(scene.snapshot(), before);
  }
  const repairBytes = await readFile(new URL('../target/wasm32-unknown-unknown/release/deedwake_repair_web.wasm', import.meta.url));
  const { instance } = await WebAssembly.instantiate(repairBytes, {});
  const repair = new Repair(instance);
  const before = repair.snapshot();
  for (const action of [8, 9, 10] as const) assert.throws(() => repair.act(action), /Invalid Wasm action/);
  assert.deepEqual(repair.snapshot(), before);
});

test('Mara remembers an actual declined discussion without preventing a later explanation', async () => {
  for (const route of [1, 2] as const) {
    const { scene } = await fresh();
    assert.doesNotMatch(act(scene, 5).dialogue, /declined to discuss/);
    const declined = act(scene, 9);
    assert.equal(declined.time, 1);
    assert.match(declined.dialogue, /You declined to discuss.*can return with an explanation later/);
    assert.equal(declined.choices.find(choice => choice.id === 9)?.enabled, false);
    assert.equal(declined.choices.find(choice => choice.id === 8)?.enabled, true);
    const trace = scene.developerTrace();
    assert.equal(scene.act(9), 1);
    assert.deepEqual(scene.snapshot(), declined);
    assert.equal(scene.developerTrace(), trace);
    act(scene, route, 5);
    assert.match(scene.snapshot().dialogue, /You declined to discuss this earlier.*No convoy message/);
    assert.match(act(scene, 8).dialogue, /cannot accept it on your word alone/);
    act(scene, 7, 8, 5);
    assert.match(scene.snapshot().dialogue, /You declined to discuss this earlier.*I accepted your explanation.*no storehouse delivery notice/);
    assert.match(act(scene, 4).dialogue, route === 1 ? /sale remains/ : /no surcharge sale/);
    assert.match(act(scene, 3).dialogue, /entered stock/);
    assert.equal(act(scene, 0).choices.find(choice => choice.id === 9)?.enabled, true);
    act(scene, route, 7, 8);
    const accepted = scene.snapshot(), acceptedTrace = scene.developerTrace();
    assert.equal(accepted.choices.find(choice => choice.id === 9)?.enabled, false);
    assert.equal(scene.act(9), 1);
    assert.deepEqual(scene.snapshot(), accepted);
    assert.equal(scene.developerTrace(), acceptedTrace);
    assert.doesNotMatch(act(scene, 5).dialogue, /declined to discuss/);
    assert.ok(scene.snapshot().journal.every(entry => !entry.startsWith('You declined to discuss')));
  }
});

test('checkpoint replay retains a selected refusal before later acceptance and rejects duplicate refusal atomically', async () => {
  for (const route of [1, 2] as const) {
    const original = await CheckpointSession.fromBytes(bytes, 'settlement');
    act(original, route, 9, 8);
    const pending = original.saveCheckpoint();
    const restored = await CheckpointSession.fromBytes(bytes, 'settlement');
    await restored.loadCheckpoint(new Blob([pending]));
    assert.deepEqual(restored.snapshot(), original.snapshot());
    assert.equal(restored.developerTrace(), original.developerTrace());
    for (const session of [original, restored]) act(session, 7, 8, 5);
    assert.deepEqual(restored.snapshot(), original.snapshot());
    assert.equal(restored.developerTrace(), original.developerTrace());
    const journal = restored.snapshot().journal;
    const refusal = journal.findIndex(entry => entry.startsWith('You declined to discuss'));
    const acceptance = journal.findIndex(entry => entry.includes('I accept your explanation'));
    assert.ok(refusal >= 0 && acceptance > refusal);
    const completed = original.saveCheckpoint();
    act(restored, 0);
    await restored.loadCheckpoint(new Blob([completed]));
    assert.deepEqual(restored.snapshot(), original.snapshot());
    assert.equal(restored.snapshot().choices.find(choice => choice.id === 8)?.enabled, false);
    assert.equal(restored.snapshot().choices.find(choice => choice.id === 9)?.enabled, false);
    const before = restored.snapshot(), trace = restored.developerTrace();
    const duplicate = { ...JSON.parse(completed), actions: [route, 9, 9] };
    await assert.rejects(restored.loadCheckpoint(new Blob([JSON.stringify(duplicate)])), /unsuccessful command/);
    assert.deepEqual(restored.snapshot(), before);
    assert.equal(restored.developerTrace(), trace);
    assert.match(act(restored, 4).dialogue, route === 1 ? /sale remains/ : /no surcharge sale/);
  }
});

test('compensation pays once only after Mara receives evidence and preserves independent choices', async () => {
  for (const route of [1, 2] as const) {
    for (const explainFirst of [false, true]) {
      const { scene } = await fresh();
      assert.match(scene.snapshot().dialogue, /one restitution credit/);
      const trace = scene.developerTrace();
      assert.match(act(scene, 10).dialogue, /No payment was made/);
      assert.equal(scene.developerTrace(), trace);
      act(scene, route, 9);
      for (let hour = 1; hour < (route === 1 ? 5 : 2); hour++) act(scene, 6);
      assert.match(act(scene, 10).dialogue, /No payment was made/);
      act(scene, 6);
      const time = scene.snapshot().time;
      const before = scene.snapshot();
      if (explainFirst) act(scene, 8);
      const paid = act(scene, 10);
      assert.equal(paid.time, time);
      assert.match(paid.dialogue, /balance is 0; collected balance is 1/);
      assert.equal(paid.choices.find(c => c.id === 10)?.enabled, false);
      assert.equal(paid.choices.find(c => c.id === 8)?.enabled, !explainFirst);
      const paidTrace = scene.developerTrace();
      assert.equal(scene.act(10), 1);
      assert.deepEqual(scene.snapshot(), paid);
      assert.equal(scene.developerTrace(), paidTrace);
      if (!explainFirst) act(scene, 8);
      const recall = act(scene, 5);
      assert.match(recall.dialogue, /declined to discuss.*accepted your explanation.*received your one restitution credit/);
      assert.match(recall.dialogue, /no storehouse delivery notice/);
      assert.ok(recall.journal.includes(before.dialogue));
      act(scene, 7);
      assert.match(act(scene, 4).dialogue, route === 1 ? /sale remains/ : /no surcharge sale/);
      assert.doesNotMatch(scene.snapshot().dialogue, /restitution/);
      assert.match(act(scene, 3).dialogue, /entered stock/);
      assert.doesNotMatch(scene.snapshot().dialogue, /restitution/);
      const reset = act(scene, 0);
      assert.equal(reset.choices.find(c => c.id === 10)?.enabled, true);
      assert.equal(reset.journal.length, 0);
      assert.doesNotMatch(act(scene, 5).dialogue, /received your one restitution credit/);
    }
  }
});

test('compensation pending and completed replay is exact and duplicate restore is atomic', async () => {
  for (const route of [1, 2] as const) {
    const original = await CheckpointSession.fromBytes(bytes, 'settlement');
    act(original, route, 9, 10);
    const pending = original.saveCheckpoint();
    const restored = await CheckpointSession.fromBytes(bytes, 'settlement');
    await restored.loadCheckpoint(new Blob([pending]));
    assert.deepEqual(restored.snapshot(), original.snapshot());
    assert.equal(restored.developerTrace(), original.developerTrace());
    for (const session of [original, restored]) act(session, 7, 10, 8, 5);
    assert.deepEqual(restored.snapshot(), original.snapshot());
    assert.equal(restored.developerTrace(), original.developerTrace());
    const completed = original.saveCheckpoint();
    act(restored, 0);
    await restored.loadCheckpoint(new Blob([completed]));
    assert.deepEqual(restored.snapshot(), original.snapshot());
    assert.equal(restored.developerTrace(), original.developerTrace());
    const before = restored.snapshot(), trace = restored.developerTrace();
    const duplicate = { ...JSON.parse(completed), actions: [route, 7, 10, 10] };
    await assert.rejects(restored.loadCheckpoint(new Blob([JSON.stringify(duplicate)])), /unsuccessful command/);
    assert.deepEqual(restored.snapshot(), before);
    assert.equal(restored.developerTrace(), trace);
    act(restored, 0, route, 7, 5);
    assert.doesNotMatch(restored.snapshot().dialogue, /received your one restitution credit/);
  }
});
