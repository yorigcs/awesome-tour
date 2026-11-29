# @awesome-tour/router

## 1.1.0

### Minor Changes

- [#12](https://github.com/yorigcs/awesome-tour/pull/12) [`998657d`](https://github.com/yorigcs/awesome-tour/commit/998657d5c0cb4aa7d7eabd0ab3f3437c1456baff) Thanks [@yorigcs](https://github.com/yorigcs)! - Directional interactive steps and scrolling that understands app shells. Interactive modal steps keep what the target opens (portalled menus, popovers, dialogs) usable and cut out of the overlay, leave focus with the user, let Tab reach the target, and mark `Tour.Next` with `data-awaiting-action`. New `targetMatch: 'first'` uses one element when a selector matches many. Scrolling measures the area actually visible (viewport cut by clipping ancestors, e.g. a panel under a fixed header), aligns tall targets by their top and nudges the right scroll container; `getVisibleArea` is exported. Tour layers default to `var(--tour-z-index, 2147483000)` and the card stays clickable when a modal dialog disables pointer events on `<body>`. Step view transitions no longer log aborted transitions. New `createTanStackRouterAdapter(router)` and `createReactRouterAdapter(router)` for tours created outside React. `advanceOn` listeners are attached as soon as the step is current, so an action taken while the target scrolls into view counts. An `advanceOn` rule can be `optional`: it advances the step but doesn't make it wait for the user. The tour follows what an interactive step's target opens (cutout and content move to the dialog, menu or listbox, and back when it closes; `followLayers={false}` opts out), and overlapping cutouts are joined (`mergeRects`) instead of refilling where they cross. `useTourStep().awaitingAction` and `data-awaiting-action` on the content tell UIs a step waits for the user, and Escape closes a layer the target opened before it closes the tour. When the target fills most of the screen (a sheet) and no side has room, the content stays on screen over it instead of leaving the viewport; smaller targets keep the content beside them.

### Patch Changes

- Updated dependencies [[`998657d`](https://github.com/yorigcs/awesome-tour/commit/998657d5c0cb4aa7d7eabd0ab3f3437c1456baff)]:
  - @awesome-tour/react@1.1.0

## 1.0.0

### Major Changes

- [#6](https://github.com/yorigcs/awesome-tour/pull/6) [`7457d44`](https://github.com/yorigcs/awesome-tour/commit/7457d440182536338adb6d3f7df2994de713f03e) Thanks [@yorigcs](https://github.com/yorigcs)! - 1.0: the API is stable and every package follows semver from here on. Breaking changes only in a major, with a codemod or a migration note.

  Since 0.1: a hardened transition pipeline (rollback, `enterTimeout`, no double hooks), targets that survive re-renders, shadow DOM, iframes and dialogs, StrictMode- and SSR-safe React bindings, resilient locators, goals, experiments, frequency caps, deep links, previews, behavior triggers, ordered checklists, per-locale step text, health checks in CI, a devtools funnel and recorder, dev diagnostics (AT001–AT008), and `@awesome-tour/elements` for apps without React. Display rules now tell completed tours from dismissed ones (`once: true | 'completed' | 'seen'`).

### Patch Changes

- [#6](https://github.com/yorigcs/awesome-tour/pull/6) [`853ad32`](https://github.com/yorigcs/awesome-tour/commit/853ad32435cd9ee11439354d34f05b4b679ae52f) Thanks [@yorigcs](https://github.com/yorigcs)! - - `createTourManager({ clock })`: the manager's "now" for schedules, cooldowns, snoozes and recorded show times (preview a campaign, test rules).
  - Logical sides: `side: 'start' | 'end'` follow the reading direction (`PhysicalSide` is exported for the placed side).
  - `Tour.Portal` also treats Radix/vaul dialogs (`role="dialog"` without `aria-modal`) as hosts, so a tour pointing into one stays clickable.
  - Real READMEs for every package; the docs, playground and examples now run on Loopwork, a beat-maker example app, with new live demos (multi-page, multiple tours, 3D, accessibility, stress lab).
- Updated dependencies [[`c1c3e3a`](https://github.com/yorigcs/awesome-tour/commit/c1c3e3a2a377ba4e3f829ec4615c12c0766d3474), [`c1c3e3a`](https://github.com/yorigcs/awesome-tour/commit/c1c3e3a2a377ba4e3f829ec4615c12c0766d3474), [`e31dd87`](https://github.com/yorigcs/awesome-tour/commit/e31dd879c5a53a0c7014bbf37537fb3f7ef52f54), [`853ad32`](https://github.com/yorigcs/awesome-tour/commit/853ad32435cd9ee11439354d34f05b4b679ae52f), [`729cdd7`](https://github.com/yorigcs/awesome-tour/commit/729cdd7c56c93f401c7d999898cba22cd2bf5bef), [`c1c3e3a`](https://github.com/yorigcs/awesome-tour/commit/c1c3e3a2a377ba4e3f829ec4615c12c0766d3474), [`7457d44`](https://github.com/yorigcs/awesome-tour/commit/7457d440182536338adb6d3f7df2994de713f03e)]:
  - @awesome-tour/react@1.0.0

## 0.1.1

### Patch Changes

- [#4](https://github.com/yorigcs/awesome-tour/pull/4) [`fdb446f`](https://github.com/yorigcs/awesome-tour/commit/fdb446fc1533e490e2db2684f95fc474b075dfe6) Thanks [@yorigcs](https://github.com/yorigcs)! - Published from GitHub Actions through npm trusted publishing, so every package now ships with a
  provenance attestation linking it to the commit and workflow that built it. No code changes.
- Updated dependencies [[`fdb446f`](https://github.com/yorigcs/awesome-tour/commit/fdb446fc1533e490e2db2684f95fc474b075dfe6)]:
  - @awesome-tour/react@0.1.1

## 0.1.0

Initial release: router adapters for multi-page tours — `@awesome-tour/router/react-router`, `/next` (App Router) and `/tanstack-router`.
