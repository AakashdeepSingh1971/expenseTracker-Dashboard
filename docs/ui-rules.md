# UI rules

Copied from the ui-reference skill (the nav-showcase repo, `GUIDE.md`) so everyone working here follows the same rules, including chats that can't see that repo. File names in backticks point into that repo, not this one. Don't edit this copy: change `GUIDE.md` and run `node scripts/export-rules.mjs <this folder>` there.

Last copied: 2026-12-22.

## Defaults for every new UI

- **Dark mode first**, with a light mode. Set the theme before first paint (see `index.html` and rule `rule-flash`).
- **One accent, 60-30-10:** 60% background, 30% supporting colour, 10% accent. Start from a palette in `src/theme.ts`.
- **No animation or gesture library** unless a demo here proves CSS can't do it. Respect reduced motion: if you shorten every animation, also set `animation-iteration-count: 1`, or loops flicker instead of stopping.
- **Every small rule and animation rule below** applies to every app. They're cheap and people notice when they're missing.
- **Before designing a screen**, look at real apps on [Mobbin](https://mobbin.com), [ScreensDesign](https://screensdesign.com) or [Refero](https://refero.design).

## Small rules (`src/rules/`): always use

| Id | Rule | How |
|---|---|---|
| `rule-submit` | Lock the button while it sends | Disable the button and change its label while the request runs. The server also rejects repeats (idempotency key). |
| `rule-hit` | 44px tap areas | Keep the icon small; `::before { content: ""; position: absolute; inset: -14px }` grows the tap area. |
| `rule-flash` | Theme before first paint | Tiny blocking script in `<head>` reads the saved theme; validate what it reads. |
| `rule-images` | Images hold their space | `width`/`height` or `aspect-ratio` on every image and embed. |
| `rule-enter` | Enter submits | Real `<form onSubmit>` with a submit button. |
| `rule-anchor` | Anchors clear the header | `scroll-margin-top` equal to the sticky header's height plus a little. |
| `rule-validate` | Check fields when you leave them | Validate on blur or submit; once an error shows, re-check on every key. `src/rules/logic.ts` `emailError`. |
| `rule-retry` | Failures offer a retry | Say what failed and whether anything changed, plus one Try again button. Never an endless spinner. |
| `rule-toast` | Toasts pause while you read | Pause on hover, focus and hidden tab. `PausableTimer` in `src/rules/logic.ts`. |
| `rule-share` | Links carry a preview | `og:title`, `og:description`, 1200 × 630 `og:image`. |
| `rule-remove` | The removal test | For each label, pill, icon, border and glow, say what job it does. If nothing is lost without it, delete it. Keep facts that help someone decide. |

## Animation rules (`src/motion/AnimRules.tsx`): always use

| Id | Rule | How |
|---|---|---|
| `an-enter` | Enter from 0.97, not 0 | `from { opacity: 0; scale: 0.97 }`, about 180 ms ease-out. |
| `an-shake` | Shake a wrong password | translateX 0, −10, 10, −6, 6, −3, 0 px over 360 ms, plus red and a message. |
| `an-accordion` | Animate height: auto | `interpolate-size: allow-keywords` (Chromium; others snap, which is fine). |
| `an-transform` | Animate transform, not top/left | transform and opacity stay smooth even when the page is busy. |
| `an-theme` | No transitions during a theme switch | A class with `transition: none` for one frame around the swap. |
| `an-tooltip` | Instant tooltips after the first | `tooltipDelay` in `src/motion/logic.ts`: 500 ms first, 0 within 400 ms of the last. |
| `an-fling` | Flicks keep their speed | Spring from the release velocity (`springStep` in `src/effects/math.ts`). |
| `an-rubber` | Rubber-band ends | `rubberBand` in `src/motion/logic.ts`, spring back on release. |
| `an-offscreen` | Pause what's off screen | Canvas and JS loops: `useLoop` in `src/effects/hooks.ts` stops when the element leaves the screen or the tab is hidden. CSS animations: an IntersectionObserver toggles a class with `animation-play-state: paused`, including `::before`/`::after`. |

## UX laws (`src/laws/`): check every screen against these

Demo `ux-laws` ("Ten laws, one app"): a cabin booking screen goes from Clunky to Effortless as you apply each law.

| Law | Ask of the screen | Fix in the demo |
|---|---|---|
| Hick's | Are there more choices than the task needs? | 12 filters become 3 and More |
| Fitts's | Is the main action big and near the thumb? | Tiny Book link becomes a wide bottom button (see `rule-hit`) |
| Jakob's | Does it work like the apps people already use? | Round mystery menu becomes a tab bar |
| Von Restorff | Is there exactly one thing that stands out? | One filled main button, quiet secondary ones |
| Aesthetic-usability | Are spacing, type and corners consistent? | One rhythm instead of uneven gaps and fonts |
| Miller's | Are long numbers and lists chunked? | `chunkCode()` in `src/laws/logic.ts`: 4821 7730 9915 |
| Tesler's | Is the user carrying complexity the app could carry? | Smart defaults: this weekend, 2 guests (`nextWeekend()`) |
| Goal-gradient | Can people see how close they are to done? | Step 2 of 3 with a head start (`stepFraction()`) |
| Doherty | Does every action answer within 400 ms? | Instant answer instead of a 1.5 s spinner (see `sp-optimistic`) |
| Peak-end | Is the ending worth remembering? | A real confirmation instead of "Booked." (see `mi-receipt`) |
