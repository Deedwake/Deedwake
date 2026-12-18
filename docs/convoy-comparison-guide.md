# Convoy delivery comparison: facilitator guide

This is an exploratory comparison of correction-delivery timing in one fictional
scene. It does not complete the broader evaluation or establish statistical
superiority. No human results are supplied by this guide.

## Conditions and preparation

- Trial A: `/trial-a.html`. Routine correction takes three fictional hours;
  Sela's verified pouch takes one.
- Trial B: `/trial-b.html`. Both corrections take three fictional hours.
- Use ordinary trial pages only. Developer traces are on `/developer.html`
  (current) and `/convoy-control-developer.html` (control).

Both trials use the same scene, observations, actions, policies and layout.
Timing text reflects each compiled condition. These pages do not promise blinded
conditions: participants can read their timing labels and inspect client files.
No telemetry is collected; record observations manually with participant consent.

For several participants, alternate A-then-B and B-then-A, keeping other
instructions and the test setting the same. Record the actual order. For one
person, treat the second trial as a familiar replay, not an independent sample.
Do not show the expected-results table below until both trials are finished.

## Trial procedure

1. Load the assigned ordinary page fresh. Confirm fictional time is zero and
   the journal is empty. Restart resets the session and retains that condition.
2. Hold the convoy, ask Mara, advance three fictional hours, and visit Ivo.
   Reading and questions do not advance time.
3. Release the convoy. Before advancing again, ask the participant what they
   think Ivo knows now and what they want to do next. Let them choose whether to
   give Sela the receipt immediately or rely on the routine correction.
4. Advance one fictional hour at a time and visit Ivo after each advancement
   until service returns. Record the route choice, release/send/return times,
   explanations and confusion. Record deviations rather than silently correcting
   them. A pouch sent later has a later due time.
5. Ask the questions below, then repeat on the other assigned page from a fresh
   session. Keep these instructions identical. Discuss differences afterward.

## Questions

- What did Mara actually see, and what was outside her view?
- What did Ivo know before and after you released the convoy? How did you learn
  whether his response changed?
- Why did you choose that delivery route? What did you expect it to change?
- When service returned, which evidence do you think permitted the change?
  What did Ivo say he used, and when did he say he changed service?
- Did that explanation match your expectation before the return visit?
  Separate what you predicted from what his response told you.
- After both trials: did the route's value change? What was confusing about the
  choices, timing labels, journal or earlier refusal?

## Facilitator check after the trials

For a hold at hour zero, refusal and release at hour three, and an immediate
Sela handoff when used, expected restoration is:

| Condition | Routine correction | Immediate Sela handoff |
| --- | --- | --- |
| A / current | Hour 6 | Hour 4 |
| B / control | Hour 6 | Hour 6 |

The routine correction is queued on release in either route. The intermediary
adds another delivery; it does not cancel or rewrite the earlier account.
Remote arrival alone adds nothing to the player's journal. A visit provides the
new response, while earlier refusals remain historical entries. Ivo names the
evidence cited by his confirmed decision and the decision hour. A simultaneous
arrival can credit the routine receipt even if Sela also sent a pouch; later
arrivals do not rewrite that cause. This explanation is encounter feedback, not
independent proof that the participant understood the route beforehand.

Report concrete observations and uncertainty. Automated correctness checks and
positive participant feedback answer different questions; neither is a complete
usability or player-value evaluation.

## Convoy trial observation

Use a built browser package and open the two ordinary trial pages in fresh tabs.
Record the commit, browser, OS, trial order, input method, and screen reader
(if used). Keep player-facing observations separate from developer traces.

| Observation | Trial A | Trial B |
| --- | --- | --- |
| Initial fictional hour shown | | |
| Advance time by keyboard twice; record each hour, focus and spoken text | | |
| Read the journal or choose a non-time action; note any repeat of the clock announcement | | |
| Restart; record the hour and whether focus stayed usable | | |
| Player account: what changed, why, and what they would do next | | |

An accessibility-tree check can establish a status role, but does not establish
what a screen reader actually spoke. Mark unobserved speech as not tested.

## Spoken checkpoint and encounter acceptance

Run this separately from participant trials. Use the ordinary pages of the
exact build under review, with a desktop browser, keyboard and screen reader.
Record the browser, OS, screen reader and verbosity settings. Start each route
fresh; record the actual spoken status, encounter text and focus destination,
not just what appears on screen.

| Step | Expected observation |
| --- | --- |
| On either trial page, tab to **Advance fictional time** and activate it twice using the keyboard. | The clock announces each new hour once. After the first advance, if the encounter changes, note the new text. On the second, unchanged encounter text is not announced again. The enabled advance button keeps focus. |
| On an ordinary convoy page, activate a focused story choice that becomes disabled, then restart using the keyboard. | Focus moves to the first enabled story choice, or enabled Restart if none remain. Restart keeps focus while usable. Unchanged choice labels are not rewritten on render. Activation that did not start with focus on that control, or focus deliberately moved elsewhere, does not take focus back. |
| On the ordinary convoy page open **Choose a checkpoint file**, then cancel the native picker without selecting a file. | Focus returns to the file input. Fictional time, encounter and journal do not change. |
| In **The last wagon** (`/dispatch.html`), hold the convoy, advance three hours, visit Ivo, then release the convoy. Download a checkpoint at this point. | It is hour 3; the refusal is in the journal and the departure is pending. Saving announces that a download was requested, not that a file was guaranteed to be written. |
| Open the file input with the keyboard, select that checkpoint, then activate **Load file · replace session**. | The load announces success and focus resumes at an enabled story choice, or Restart if none are available. Time is still hour 3, with the same encounter and journal. Unchanged encounter text is not announced again just because the checkpoint loaded. |
| Advance three hours without using Sela, visit Ivo and book the next wagon. Download the completed checkpoint, restart, and reload that completed checkpoint. | The missed departure and rebooking remain in the journal. The original missed departure is not rewritten, and the next wagon cannot be booked twice. |
| From the dispatch page, select a checkpoint from the ordinary non-dispatch convoy and activate **Load file · replace session**. | An announced error says the current session was preserved. Focus returns to the file input if it was displaced during load; hour, encounter and journal remain unchanged. |

For a load that is visibly pending, deliberately move focus to a different
control in the page and verify load completion does not take it back. If the
load finishes before you can move focus, mark only this timing case
**Inconclusive**. Mark the speech or native picker case **Untested** if it
was not observed. Automated DOM, Wasm and focus-helper tests do not count as
spoken or native-picker acceptance.
