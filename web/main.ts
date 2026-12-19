import { ACTIONS as CONVOY_ACTIONS, DISPATCH_ACTIONS, loadConvoy } from './convoy.ts';
import { CapacityError, ConfiguredConvoy, loadConfiguredConvoy } from './configured.ts';
import { STUDY_CONDITIONS, StudyConvoy, loadStudyConvoy } from './study.ts';
import type { StudyCondition } from './study.ts';
import { CheckpointSession, loadCheckpointConvoy } from './checkpoint.ts';
import { SETTLEMENT_ACTIONS, loadSettlement } from './settlement.ts';
import { restoreCheckpointFocus } from './checkpoint-focus.ts';
import { restoreChoiceFocus } from './choice-focus.ts';
import { updateLiveText } from './live-text.ts';
import { ACTIONS as REPAIR_ACTIONS, Repair, loadRepair } from './repair.ts';
import { renderRepairInspection } from './inspection.ts';
import { DEVELOPER_CASES, renderDeveloperCheck } from './checks.ts';
import type { Action, Fixture } from './fixture.ts';
import './style.css';

const root = document.querySelector('main');
if (!root) throw new Error('The page requires a main element.');
const repair = document.body.dataset.example === 'repair';
const settlement = document.body.dataset.example === 'settlement';
const configured = document.body.dataset.configured === 'true';
const trial = document.body.dataset.trial;
const study = document.body.dataset.study;
const studyPage = study !== undefined;
const studyTrial = document.body.dataset.studyTrial;
if (studyTrial !== undefined && !['A', 'B', 'C', 'D'].includes(studyTrial)) throw new Error('Invalid study trial label.');
const developer = document.body.dataset.developer === 'true';
const checkpointPage = !repair && !trial && !developer && !studyPage;
const condition = document.body.dataset.convoyCondition;
const actions = repair ? REPAIR_ACTIONS : settlement ? SETTLEMENT_ACTIONS : condition === 'dispatch' ? DISPATCH_ACTIONS : CONVOY_ACTIONS;
const scene = settlement
  ? '<div class="scene" role="img" aria-label="The quartermaster receives grain reports and stock. The merchant receives rationing orders. Mara receives her own messages."><span><b>01 / STOREHOUSE</b><i aria-hidden="true">▤<br>↓<br>⌂</i>Quartermaster</span><span><b>02 / MARKET</b><i aria-hidden="true">○<br>─────────<br>▱</i>Merchant</span><span><b>03 / COMMAND</b><i aria-hidden="true">○<br>╱│╲<br>╱ ╲</i>Mara</span></div>'
  : repair
  ? '<div class="scene" role="img" aria-label="Intake receives reports. The technician inspects and repairs. Collection receives ready notices."><span><b>01 / INTAKE</b><i aria-hidden="true">▤<br>↓<br>○</i>Reports &amp; questions</span><span><b>02 / WORKBENCH</b><i aria-hidden="true">♧<br>─────────<br>⚒</i>Inspection &amp; repair</span><span><b>03 / COLLECTION</b><i aria-hidden="true">▣<br>↓<br>⌂</i>Ready notices</span></div>'
  : `<div class="scene" role="img" aria-label="${configured ? 'Mara and Sela are at the convoy gate and road. Ivo runs the depot.' : 'Mara watches the gate. Sela travels the convoy road. Ivo runs the depot.'}"><span><b>01 / GATE</b><i aria-hidden="true">○<br>╱│╲<br>╱ ╲</i>Mara</span><span><b>02 / ROAD</b><i aria-hidden="true">▱ ▱ ▱<br>─────────<br>○</i>Sela</span><span><b>03 / DEPOT</b><i aria-hidden="true">⌂<br>○<br>╱│╲</i>Ivo</span></div>`;
root.innerHTML = `<header><p class="eyebrow">DEEDWAKE · ${settlement ? 'THE GRAIN SETTLEMENT' : repair ? 'THE REPAIR CAFÉ' : 'THE GATE RECEIPT'}${studyTrial ? ` · STUDY ${studyTrial}` : trial === 'A' || trial === 'B' ? ` · TRIAL ${trial}` : ''}</p><h1>${settlement ? 'News is not grain.' : repair ? 'A second chance.' : condition === 'dispatch' ? 'The last wagon.' : studyPage || configured ? 'The gate receipt.' : 'An incomplete account.'}</h1><p class="intro">${settlement ? 'A report, a correction, and a convoy still on the road. What has each person learned?' : repair ? 'One donated appliance. Three desks. Reports travel before decisions change.' : 'One convoy. Three people. A chance to set the record right.'}</p>${trial || studyPage ? '' : `<a class="example-link" href="${repair || settlement ? '/' : '/repair.html'}">${repair || settlement ? 'Play the gate receipt' : 'Visit the repair café'} →</a>`}${!trial && !studyPage && !developer && !repair && !settlement && !configured && condition === undefined ? ' <a class="example-link" href="/dispatch.html">Play the last wagon →</a> <a class="example-link" href="/settlement.html">Visit the grain settlement →</a>' : ''}</header>
${scene}
<div class="time"><p id="clock" role="status">Fictional time: loading…</p><p class="hint">Only “Advance fictional time” moves the clock. Reading and other choices take no time.</p></div>
<p id="status" role="status" aria-live="polite">Loading the Rust simulation…</p>
<section aria-labelledby="encounter-heading"><h2 id="encounter-heading">Your encounter</h2><p id="response" aria-live="polite" aria-atomic="true"></p></section>
<nav id="choices" aria-label="Your choices"></nav>
<section aria-labelledby="journal-heading"><h2 id="journal-heading">Your journal</h2><p class="hint">Only things you have done or learned. Earlier entries remain a record of that moment.</p><ul id="journal"></ul><p id="empty-journal" class="hint">${repair ? 'No appliance report recorded yet.' : 'No incident recorded yet.'}</p></section>
${checkpointPage ? '<section aria-labelledby="checkpoint-heading"><h2 id="checkpoint-heading">Save and resume</h2><p class="hint">Download a checkpoint to keep this session. Loading a compatible file replaces your current session. Files stay on your device; nothing is uploaded to a service.</p><button id="save-checkpoint" class="secondary" disabled>Save · download checkpoint</button><p id="checkpoint-limit" class="hint">Checkpoints are loading…</p><label for="checkpoint-file">Choose a checkpoint file</label><input id="checkpoint-file" type="file" accept=".json,application/json" disabled><button id="load-checkpoint" class="secondary" disabled>Load file · replace session</button><p id="checkpoint-status" role="status" aria-live="polite"></p></section>' : ''}
<footer><button id="restart" class="secondary" disabled>Restart fixture</button><p class="hint">${checkpointPage ? 'Restart clears this session. A downloaded checkpoint remains on your device.' : 'Restart clears this session. Nothing is saved or sent outside this page.'}</p></footer>`;

function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`The page requires ${selector}.`);
  return found;
}

const clock = element('#clock');
const response = element('#response');
const status = element('#status');
const journal = element('#journal');
const emptyJournal = element('#empty-journal');
const restart = element<HTMLButtonElement>('#restart');
const checkpointSave = checkpointPage ? element<HTMLButtonElement>('#save-checkpoint') : undefined;
const checkpointLoad = checkpointPage ? element<HTMLButtonElement>('#load-checkpoint') : undefined;
const checkpointFile = checkpointPage ? element<HTMLInputElement>('#checkpoint-file') : undefined;
const checkpointStatus = checkpointPage ? element('#checkpoint-status') : undefined;
const checkpointLimit = checkpointPage ? element('#checkpoint-limit') : undefined;
let failed = false;
let trace: HTMLPreElement | undefined;
let inspection: HTMLDivElement | undefined;
let checkRun: HTMLButtonElement | undefined;
if (developer) {
  const section = document.createElement('aside');
  section.className = 'developer';
  const title = document.createElement('h2');
  title.textContent = repair ? 'Developer fixture · inspection and case checks' : 'Developer fixture · read-only causal trace';
  const hint = document.createElement('p');
  hint.textContent = `${repair ? 'Prospective decisions, actual action history, and causal trace.' : 'Executed outcomes and causes.'} This page exposes information outside the player’s perspective; use the ordinary page for playtests.`;
  if (repair) {
    inspection = document.createElement('div');
    section.append(title, hint, inspection);
    const traceTitle = document.createElement('h3');
    traceTitle.textContent = 'Read-only causal trace';
    const checks = document.createElement('section');
    checks.setAttribute('aria-labelledby', 'developer-checks-title');
    const checkTitle = document.createElement('h3');
    checkTitle.id = 'developer-checks-title';
    checkTitle.textContent = 'Run a developer case';
    const explanation = document.createElement('p');
    explanation.className = 'hint';
    explanation.textContent = 'Run one of five existing Rust cases using the compiled configuration in a fresh, separate validation fixture. The interactive encounter, journal, time, inspection and trace are untouched. No configuration is edited.';
    const label = document.createElement('label');
    label.htmlFor = 'developer-check-case';
    label.textContent = 'Developer case';
    const select = document.createElement('select');
    select.id = label.htmlFor;
    for (const choice of DEVELOPER_CASES) {
      const option = document.createElement('option');
      option.value = String(choice.id);
      option.textContent = choice.label;
      select.append(option);
    }
    checkRun = document.createElement('button');
    checkRun.type = 'button';
    checkRun.textContent = 'Run check';
    checkRun.disabled = true;
    const result = document.createElement('div');
    result.setAttribute('aria-live', 'polite');
    checkRun.addEventListener('click', () => {
      if (!(fixture instanceof Repair)) return;
      try {
        const report = fixture.runDeveloperCheck(Number(select.value));
        renderDeveloperCheck(result, report, fixture.developerInspection().configuration);
      } catch (error) {
        const failure = document.createElement('p');
        failure.setAttribute('role', 'alert');
        failure.textContent = `Developer check unavailable. ${error instanceof Error ? error.message : String(error)}`;
        result.replaceChildren(failure);
      }
    });
    checks.append(checkTitle, explanation, label, select, checkRun, result);
    section.append(checks, traceTitle);
  } else {
    section.append(title, hint);
  }
  trace = document.createElement('pre');
  trace.setAttribute('aria-label', 'Read-only developer trace');
  section.append(trace);
  root.after(section);
}

let fixture: Fixture | CheckpointSession | undefined;
let studySelect: HTMLSelectElement | undefined;
let studyLoading = false;
if (studyPage && developer) {
  const controls = document.createElement('section');
  const label = document.createElement('label');
  label.htmlFor = 'study-condition';
  label.textContent = 'Compiled study condition';
  studySelect = document.createElement('select');
  studySelect.id = label.htmlFor;
  for (const condition of STUDY_CONDITIONS) {
    const option = document.createElement('option');
    option.value = condition.key;
    option.textContent = condition.label;
    option.selected = condition.key === study;
    studySelect.append(option);
  }
  studySelect.disabled = true;
  const select = studySelect;
  const note = document.createElement('p');
  note.className = 'hint';
  note.textContent = 'Changing the compiled condition creates a fresh session. Ordinary study pages do not show this selector or trace.';
  select.addEventListener('change', async () => {
    if (studyLoading || failed) return;
    studyLoading = true;
    const previous = fixture;
    select.disabled = true;
    for (const button of [...buttons, restart]) button.disabled = true;
    try {
      const candidate = await loadStudyConvoy(new URL('/convoy.wasm', window.location.href), select.value as StudyCondition);
      candidate.snapshot();
      candidate.developerTrace();
      fixture = candidate;
      status.textContent = 'Fresh study session selected.';
      render();
    } catch (error) {
      fixture = previous;
      if (previous instanceof StudyConvoy) select.value = previous.studyConfiguration().key;
      status.textContent = `Study selection failed; previous session preserved. ${error instanceof Error ? error.message : String(error)}`;
      render();
    } finally {
      studyLoading = false;
      select.disabled = failed;
      render();
    }
  });
  controls.append(label, select, note);
  document.querySelector('aside.developer')!.prepend(controls);
}
const buttons = actions.map(action => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = action.label;
  button.disabled = true;
  button.addEventListener('click', () => choose(action.id, button));
  return button;
});
element('#choices').replaceChildren(...buttons);

function fail(error: unknown): void {
  failed = true;
  status.setAttribute('role', 'alert');
  status.textContent = `Simulation unavailable. ${error instanceof Error ? error.message : String(error)} Reload the page to try again.`;
  for (const button of [...buttons, restart]) button.disabled = true;
  for (const control of [checkpointSave, checkpointLoad, checkpointFile, studySelect]) if (control) control.disabled = true;
}

function render(): void {
  if (!fixture) return;
  const view = fixture.snapshot();
  const checkpoint = fixture instanceof CheckpointSession ? fixture : undefined;
  const developerText = developer ? fixture.developerTrace() : undefined;
  const developerInspection = inspection && fixture instanceof Repair ? fixture.developerInspection() : undefined;
  const time = `Fictional time: hour ${view.time}`;
  // Do not reannounce unchanged time or dialogue on a render.
  updateLiveText(clock, time);
  updateLiveText(response, view.dialogue);
  view.choices.forEach((choice, index) => {
    updateLiveText(buttons[index]!, choice.label);
    buttons[index]!.disabled = failed || studyLoading || Boolean(checkpoint?.busy) || !choice.enabled;
  });
  // Preserve historical entries when a choice leaves them unchanged.
  let retained = 0;
  while (retained < view.journal.length &&
         journal.children[retained]?.textContent === view.journal[retained]) retained++;
  while (journal.children.length > retained) journal.lastElementChild!.remove();
  for (const fact of view.journal.slice(retained)) {
    const item = document.createElement('li');
    item.textContent = fact;
    journal.append(item);
  }
  emptyJournal.hidden = view.journal.length > 0;
  restart.disabled = failed || studyLoading || Boolean(checkpoint?.busy);
  if (checkpointSave && checkpointLoad && checkpointFile && checkpointLimit) {
    checkpointSave.disabled = failed || !checkpoint?.canSave;
    checkpointFile.disabled = failed || !checkpoint || checkpoint.busy;
    checkpointLoad.disabled = failed || !checkpoint || checkpoint.busy || checkpointFile.files?.length !== 1;
    checkpointLimit.textContent = checkpoint?.checkpointMessage ?? 'Checkpoints are unavailable.';
  }
  if (trace && developerText !== undefined) trace.textContent = developerText;
  if (inspection && developerInspection) renderRepairInspection(inspection, developerInspection);
}

function choose(action: Action, button: HTMLButtonElement): void {
  if (!fixture || failed || studyLoading || (fixture instanceof CheckpointSession && fixture.busy)) return;
  const startedOnChoice = document.activeElement === button;
  try {
    const result = fixture.act(action);
    render();
    status.textContent = result === 2 ? 'The fictional time limit has been reached. You can restart the fixture.' : result === 1 ? 'That choice is currently unavailable.' : '';
  } catch (error) {
    if (error instanceof CapacityError) {
      status.textContent = error.message;
      render();
    } else fail(error);
  }
  restoreChoiceFocus(startedOnChoice, document, button, buttons, restart);
}

restart.addEventListener('click', () => choose(0, restart));
checkpointFile?.addEventListener('change', () => render());
checkpointSave?.addEventListener('click', () => {
  if (!(fixture instanceof CheckpointSession) || fixture.busy || failed || !checkpointStatus) return;
  let url: string | undefined;
  try {
    const contents = fixture.saveCheckpoint();
    url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = settlement ? 'deedwake-settlement-checkpoint.json' : 'deedwake-convoy-checkpoint.json';
    document.body.append(link);
    link.click();
    link.remove();
    checkpointStatus.textContent = 'Checkpoint download requested. Keep the file to resume this session in the same build.';
  } catch (error) {
    checkpointStatus.textContent = `Could not save: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    if (url) { const completed = url; setTimeout(() => URL.revokeObjectURL(completed), 0); }
  }
});
checkpointLoad?.addEventListener('click', async () => {
  if (!(fixture instanceof CheckpointSession) || fixture.busy || failed || !checkpointStatus || !checkpointFile || !checkpointLoad) return;
  const file = checkpointFile.files?.[0];
  if (!file) return;
  const startedOnLoad = document.activeElement === checkpointLoad;
  const session = fixture;
  const loading = session.loadCheckpoint(file);
  let loaded = false;
  checkpointStatus.textContent = 'Checking the checkpoint. Your current session stays intact until loading succeeds.';
  render();
  try {
    await loading;
    loaded = true;
    checkpointFile.value = '';
    checkpointStatus.textContent = 'Checkpoint loaded. Continue from the restored fictional time.';
    status.textContent = '';
  } catch (error) {
    checkpointStatus.textContent = `Checkpoint not loaded. Current session preserved. ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    render();
    const destination = loaded ? (buttons.find(button => !button.disabled) ?? restart) : checkpointFile;
    restoreCheckpointFocus(startedOnLoad, document, checkpointLoad, destination);
  }
});
try {
  if (settlement && (configured || repair || studyPage || trial !== undefined || condition !== undefined)) throw new Error('Settlement and other scene settings cannot be combined.');
  if (condition !== undefined && condition !== 'current' && condition !== 'control' && condition !== 'dispatch') throw new Error('Invalid convoy condition.');
  if (studyPage && !STUDY_CONDITIONS.some(condition => condition.key === study)) throw new Error('Invalid study condition.');
  if (studyPage && (repair || condition !== undefined || trial !== undefined)) throw new Error('Study and legacy scene settings cannot be combined.');
  if (configured && (repair || studyPage || trial !== undefined || condition !== undefined)) throw new Error('Configured and legacy scene settings cannot be combined.');
  fixture = settlement
    ? checkpointPage
      ? await loadCheckpointConvoy(new URL('/convoy.wasm', window.location.href), 'settlement')
      : await loadSettlement(new URL('/convoy.wasm', window.location.href))
    : configured
    ? checkpointPage
      ? await loadCheckpointConvoy(new URL('/convoy.wasm', window.location.href), undefined, true)
      : await loadConfiguredConvoy(new URL('/convoy.wasm', window.location.href))
    : studyPage
    ? await loadStudyConvoy(new URL('/convoy.wasm', window.location.href), study as StudyCondition)
    : repair
      ? await loadRepair(new URL('/repair.wasm', window.location.href))
      : checkpointPage
        ? await loadCheckpointConvoy(new URL('/convoy.wasm', window.location.href), condition)
        : await loadConvoy(new URL('/convoy.wasm', window.location.href), condition);
  if (configured && developer && fixture instanceof ConfiguredConvoy) {
    const metadata = document.createElement('pre');
    metadata.textContent = JSON.stringify(fixture.configuration, null, 2);
    metadata.setAttribute('aria-label', 'Compiled convoy configuration');
    document.querySelector('aside.developer')!.prepend(metadata);
  }
  render();
  if (checkRun) checkRun.disabled = false;
  if (studySelect) studySelect.disabled = false;
  status.textContent = '';
} catch (error) {
  fail(error);
}
