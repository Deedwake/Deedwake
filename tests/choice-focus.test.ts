// @ts-ignore Node built-ins are provided by the test runtime; no Node typings dependency.
import test from 'node:test';
// @ts-ignore Node built-ins are provided by the test runtime.
import assert from 'node:assert/strict';
import { restoreChoiceFocus } from '../web/choice-focus.ts';

function controls() {
  const body = {} as HTMLElement;
  let active: Element | null = body;
  const focused: HTMLButtonElement[] = [];
  const button = (disabled = false) => ({
    disabled,
    focus() { active = this as HTMLButtonElement; focused.push(this as HTMLButtonElement); },
  }) as HTMLButtonElement;
  const activated = button();
  const unavailable = button(true);
  const enabled = button();
  const restart = button();
  const documentFocus = { get activeElement() { return active; }, body };
  return {
    body, button, activated, unavailable, enabled, restart, documentFocus, focused,
    setActive(value: Element | null) { active = value; },
  };
}

test('a focused choice that becomes disabled resumes at the first enabled story choice', () => {
  for (const displaced of [false, true]) {
    const c = controls();
    c.setActive(c.activated);
    const startedOnChoice = c.documentFocus.activeElement === c.activated;
    c.activated.disabled = true;
    if (displaced) c.setActive(c.body);
    restoreChoiceFocus(startedOnChoice, c.documentFocus, c.activated,
      [c.unavailable, c.activated, c.enabled], c.restart);
    assert.equal(c.documentFocus.activeElement, c.enabled);
    assert.deepEqual(c.focused, [c.enabled]);
  }
});

test('a disabled focused choice falls back to enabled restart when no story choice is usable', () => {
  const c = controls();
  c.activated.disabled = true;
  c.setActive(c.body);
  restoreChoiceFocus(true, c.documentFocus, c.activated, [c.activated, c.unavailable], c.restart);
  assert.equal(c.documentFocus.activeElement, c.restart);
  c.restart.disabled = true;
  c.setActive(c.body);
  restoreChoiceFocus(true, c.documentFocus, c.activated, [c.activated, c.unavailable], c.restart);
  assert.equal(c.documentFocus.activeElement, c.body, 'failure with no usable control does not focus a disabled restart');
  assert.deepEqual(c.focused, [c.restart]);
});

test('enabled choices, repeated time advances and restart retain focus without refocusing', () => {
  const c = controls();
  for (const activated of [c.enabled, c.activated, c.activated, c.restart]) {
    c.setActive(activated);
    restoreChoiceFocus(true, c.documentFocus, activated, [c.enabled, c.activated], c.restart);
    assert.equal(c.documentFocus.activeElement, activated);
  }
  // Even displaced focus is not reclaimed while the activated control is usable.
  c.setActive(c.body);
  restoreChoiceFocus(true, c.documentFocus, c.activated, [c.enabled], c.restart);
  assert.equal(c.documentFocus.activeElement, c.body);
  assert.deepEqual(c.focused, []);
});

test('activation without focus ownership and intentional focus elsewhere are preserved', () => {
  const c = controls();
  const other = c.button();
  c.activated.disabled = true;
  for (const active of [c.body, c.activated, other, null]) {
    c.setActive(active);
    restoreChoiceFocus(false, c.documentFocus, c.activated, [c.enabled], c.restart);
    assert.equal(c.documentFocus.activeElement, active);
  }
  for (const active of [other, c.enabled, c.restart, null]) {
    c.setActive(active);
    restoreChoiceFocus(true, c.documentFocus, c.activated, [c.enabled], c.restart);
    assert.equal(c.documentFocus.activeElement, active);
  }
  assert.deepEqual(c.focused, []);
});
