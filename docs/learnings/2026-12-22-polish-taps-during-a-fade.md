# Polish round: a fade that swallowed the taps

*2026-12-22. Design: [`docs/specs/2026-12-22-polish-design.md`](../specs/2026-12-22-polish-design.md). Plan: [`docs/plans/2026-12-22-polish-round.md`](../plans/2026-12-22-polish-round.md). PRs #120 to #124 here, and #79 to #92 in tonalli-web. Live since 2026-12-22.*

> **Draft written by Claude, for Itzli to correct.** The facts come from the code and the PRs. What you would explain differently, or do not agree with, is yours to change.

## What works now

The profile menu shows what is stored, the theme and "Cerrar sesión". Informe is one card per group. When the period changes, the old figures stay until the new ones arrive, and the page fades from one to the other in 220 ms.

This note is only about that fade. It was the smallest thing on the list to look at, and the one that broke the most.

## What there is to learn

**What a view transition is.** `document.startViewTransition()` takes a picture of the page, runs the change, and fades from the picture to the new content. The old and the new charts are never in the page together, so nothing is duplicated. That is why the design chose it ([`crossfade.ts`](https://github.com/Itzli2000/tonalli-web/blob/main/src/crossfade.ts)).

**While it fades, the page does not get the taps.** The browser draws the fade over the page, and a tap falls on `<html>`, not on the button that you see under your finger. Choose "30 d", change your mind and tap "Todo" at once: the second tap was lost. Nothing failed and nothing was logged. It happened in Chromium and in WebKit, and `pointer-events: none` on the layer of the fade did not help.

**The fix: end the fade and give the tap back.** When the finger lifts, the code ends the fade, looks for the element under the finger with `elementFromPoint()`, and sends it a click ([`tap-through-fade.ts`](https://github.com/Itzli2000/tonalli-web/blob/main/src/tap-through-fade.ts)). Some browsers then send their own click too, so that one is stopped. If not, "Comparar" would turn on and off again.

**The fix had the same kind of bug, the other way round.** An open list turns off the page behind it, so a press outside the list also falls on `<html>`. The first version did not check that a fade was still running. After one fade, closing a list with the mouse clicked the link behind it, and the app went to another screen. Now a press counts only if it starts or ends in a fade, and never if a list or a dialog is open.

**The simplest answer to a hard case can be not to animate.** With "Elegir fechas" open, a press inside the dialog during a fade fell outside it, so the dialog closed and the typed dates were lost. There the content now changes at once. The same with the profile menu open, and while the section changes. A fade is decoration: if it can cost the user something, it goes.

## How it was found

**The unit tests could not see it.** They run in jsdom, which has no view transitions and draws nothing. The transition there is a stand-in, and it does only what its author already knows. In the first tests the fade never finished, so no test could ask what happens after it.

**A real browser, and many moments.** The plan asked for quick taps in a real browser. A script made the second tap at 17 moments, from before the answer to after the fade, with touch and with mouse, in both engines. One tap by hand can fall at a good moment and prove nothing.

**The test harness hid an error.** One script wrapped `startViewTransition` to watch it, and the wrapper handled its promises. So the page seemed clean. Without the wrapper, an answer that arrived just after a tap on a section left an unhandled `AbortError`. A tool that watches must not change what it watches.

**Each case came out in a different look.** The lost tap came out in the task's own check, the list and the `AbortError` in its review, the dialog in the second review, and the profile menu in the review of the next task.

## What is still open

- A mouse press that opens a list during the fade is lost, because the list opens on the press and the code gives back a click.
- The 17 moments were checked in Chromium and WebKit on a computer. On a real iPhone it was only used by hand, and nothing was wrong.

## Questions to check yourself

1. Why does the tap fall on `<html>` if the button is in the page the whole time?
2. After giving the tap back, why must the browser's own click be stopped?
3. Why is there no fade while a dialog is open, instead of giving the tap back there too?

## Closed

- Deployed on 2026-12-22, without migrations. Itzli tried it on his iPhone the same day ([roadmap](../roadmap.md)).
