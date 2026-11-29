---
"@awesome-tour/core": minor
"@awesome-tour/react": minor
"@awesome-tour/router": minor
---

Directional interactive steps and scrolling that understands app shells. Interactive modal steps keep what the target opens (portalled menus, popovers, dialogs) usable and cut out of the overlay, leave focus with the user, let Tab reach the target, and mark `Tour.Next` with `data-awaiting-action`. New `targetMatch: 'first'` uses one element when a selector matches many. Scrolling measures the area actually visible (viewport cut by clipping ancestors, e.g. a panel under a fixed header), aligns tall targets by their top and nudges the right scroll container; `getVisibleArea` is exported. Tour layers default to `var(--tour-z-index, 2147483000)` and the card stays clickable when a modal dialog disables pointer events on `<body>`. Step view transitions no longer log aborted transitions. New `createTanStackRouterAdapter(router)` and `createReactRouterAdapter(router)` for tours created outside React. `advanceOn` listeners are attached as soon as the step is current, so an action taken while the target scrolls into view counts. An `advanceOn` rule can be `optional`: it advances the step but doesn't make it wait for the user.
