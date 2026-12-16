# sticky-steps

A scroll story: a media column stays pinned (`position: sticky`) while a column of steps, each one screen tall, scrolls past it. Scrolling stays native and free, but when a scroll ends between two steps the page glides to the next step **in the direction you were scrolling**. One mouse-wheel notch or a short swipe moves exactly one step, and it never pulls you back. Optional dots act as pagination buttons.

No dependencies, about 3 KB minified. Plain ES module, works with any markup and any CSS (plain CSS, Tailwind, a WordPress block, a React component).

```mermaid
flowchart LR
  A[User scrolls] --> B{Scroll ended?<br/>scrollend + 90 ms}
  B -- between two steps --> C[Glide to the next step<br/>in the scroll direction]
  B -- on a step --> D[Do nothing]
  B -- above the first / below the last --> E{Within 60% of a screen?}
  E -- yes, scrolling in --> F[Glide to the first / last step]
  E -- no, or scrolling out --> G[Let the page scroll freely]
```

## Why not CSS scroll snapping

- `scroll-snap-type: y proximity` pulls a short scroll back to the step it started from, so a single mouse-wheel notch gets you stuck.
- `scroll-snap-type: y mandatory` traps the page inside the block.
- CSS can't snap by scroll direction, and it can't let go after the last step.

## Install

The repo is private, so install it from GitHub over SSH (pin a tag or commit):

```bash
npm install git+ssh://git@github.com/neojp/sticky-steps.git#v0.1.0
```

Or copy `src/sticky-steps.js` (and optionally `src/sticky-steps.css`) into the project.

## Markup

The script only needs the data attributes. The classes belong to the optional base CSS.

```html
<section class="sticky-steps" data-sticky-steps>
  <div class="sticky-steps__layout">
    <div class="sticky-steps__pin" data-sticky-pin>
      <img class="sticky-steps__media" src="photo.webp" alt="">
      <ol class="sticky-steps__dots" aria-label="Steps">
        <li><button class="sticky-steps__dot-button" type="button" data-dot-button="0" aria-label="Go to step 1 of 3"><span class="sticky-steps__dot" data-dot></span></button></li>
        <li><button class="sticky-steps__dot-button" type="button" data-dot-button="1" aria-label="Go to step 2 of 3"><span class="sticky-steps__dot" data-dot></span></button></li>
        <li><button class="sticky-steps__dot-button" type="button" data-dot-button="2" aria-label="Go to step 3 of 3"><span class="sticky-steps__dot" data-dot></span></button></li>
      </ol>
    </div>
    <div class="sticky-steps__steps">
      <div class="sticky-steps__step" data-step>…</div>
      <div class="sticky-steps__step" data-step>…</div>
      <div class="sticky-steps__step" data-step>…</div>
    </div>
  </div>
</section>
```

| Attribute | On | Required |
| :--- | :--- | :--- |
| `data-sticky-steps` | The root (used by `initStickySteps()`) | For auto-init |
| `data-step` | Each step | Yes |
| `data-sticky-pin` | The pinned element. Its computed `top` is read as the header offset | Recommended |
| `data-dot-button="N"` | Each dot button (N = step index; falls back to its position) | No |
| `data-dot` | The visual dot inside each button | No |

## CSS

`src/sticky-steps.css` is an optional base layout: a two-column grid from 1024px, the sticky pin, steps one screen tall, and the dots.

```css
@import "sticky-steps/css";

.sticky-steps {
  --sticky-steps-offset: 80px;      /* fixed header height */
  --sticky-steps-media-width: 50%;  /* media column width */
  --sticky-steps-dot-size: 10px;
  --sticky-steps-dot-color: #fff;
}
```

The rules that matter, if you'd rather write your own:

- The pin is `position: sticky; top: <offset>; height: calc(100svh - <offset>)` from the breakpoint up.
- Each step is at least `calc(100svh - <offset>)` tall and centers its content.
- The breakpoint must match the script's `media` option (default `(min-width: 1024px)`).
- The script reads the pin's computed `top`, so if the header height changes per breakpoint (or with an admin bar or a banner), drive it from one CSS variable and the script follows.

### Tailwind version

```html
<section data-sticky-steps>
  <div class="grid grid-cols-1 lg:grid-cols-2 lg:items-start">
    <div class="relative h-80 lg:sticky lg:top-[var(--nav-bottom,0px)] lg:h-[calc(100svh-var(--nav-bottom,0px))]" data-sticky-pin>
      <img class="absolute inset-0 size-full object-cover" src="photo.webp" alt="">
      <ol class="absolute left-full top-1/2 hidden -translate-y-1/2 flex-col lg:flex">
        <li><button class="flex size-5 items-center justify-center" type="button" data-dot-button="0" aria-label="Go to step 1 of 3">
          <span class="size-2.5 rounded-full border border-white transition-colors" data-dot></span>
        </button></li>
        …
      </ol>
    </div>
    <div class="flex flex-col gap-16 py-16 lg:gap-0 lg:py-0">
      <div class="flex flex-col justify-center lg:min-h-[calc(100svh-var(--nav-bottom,0px))]" data-step>…</div>
      …
    </div>
  </div>
</section>
```

```js
initStickySteps( '[data-sticky-steps]', { activeClass: 'bg-white!' } );
```

Write active classes out in full somewhere Tailwind scans (the JS file is enough), so they get generated.

## JavaScript

```js
import { initStickySteps, createStickySteps } from 'sticky-steps';

// Every [data-sticky-steps] on the page
const blocks = initStickySteps();

// Or one element, with options
const steps = createStickySteps( document.querySelector( '#story' ), {
  media: '(min-width: 900px)',
  onChange: ( index, { source } ) => console.log( 'step', index, source ),
} );

steps.goTo( 2 );     // glide to the third step
steps.index;         // the active step
steps.refresh();     // re-measure (rarely needed: a ResizeObserver already does it)
steps.destroy();     // remove every listener
```

### Options

| Option | Default | What it does |
| :--- | :--- | :--- |
| `stepSelector` | `'[data-step]'` | Steps inside the root |
| `pinSelector` | `'[data-sticky-pin]'` | The pinned element (its computed `top` is the header offset) |
| `dotSelector` | `'[data-dot]'` | Visual dots |
| `dotButtonSelector` | `'[data-dot-button]'` | Dot buttons |
| `activeClass` | `''` | Class(es) added to the active step and dot (space-separated), for utility CSS |
| `media` | `'(min-width: 1024px)'` | Only settle while this matches. A string, a `MediaQueryList`, or `null` for always |
| `offset` | `null` | Header height in px. `null` reads the pin's computed `top`; a number or a function overrides it |
| `settleDelay` | `150` | ms without scroll events before settling, in browsers without `scrollend` |
| `endDelay` | `90` | ms after `scrollend` before settling, so a gesture that carries on cancels it |
| `tolerance` | `3` | px from the middle that counts as "on a step" |
| `fixUp` | `40` | A glide that stops this many px short (display scaling, rounding) is corrected |
| `enterRatio` | `0.6` | Scrolling in from above or below settles on the first or last step from this share of a screen away |
| `smooth` | `true` | Smooth glides (always instant with `prefers-reduced-motion`) |
| `onChange` | `null` | `( index, { root, source } )`, source is `'scroll'`, `'dot'` or `'api'` |

### State in the DOM

- The active step and dot get `data-active` (plus `activeClass`, if set).
- The active dot button gets `aria-current="step"`.
- The root gets `data-active-step="N"` and fires `sticky-steps:change` (`event.detail = { index, source }`).

## Behaviour details

- **Direction** is measured over the whole scroll since the page last came to rest, not from the last event. A trackpad's momentum can wobble at the end, and a `wheel` event can reach the page after the scroll it caused.
- **Settling** waits for `scrollend` (Chrome 114+, Firefox 109+, Safari 26+) plus 90 ms, or 150 ms without scroll events in older browsers. `scrollend` waits for the user to lift their fingers and for momentum to stop.
- **Taking over:** any wheel, touch, key or pointer input cancels a glide in progress, and the new scroll is measured from there.
- **Dots:** clicking a dot keeps only that dot active while the page glides past the steps in between. Clicking the current step's dot does nothing.
- **Layout changes:** a `ResizeObserver` watches the pin and the root. The pin is `100svh` minus the offset and the root is as tall as the steps, so a header changing height, a banner closing, fonts or images loading, or the window resizing all re-measure the offset and the active step, without needing a scroll. Browsers without `ResizeObserver` fall back to the window `resize` event.
- **Crossing the breakpoint** (the `media` query changes) drops any glide in progress.
- **Small screens** (when `media` doesn't match): nothing settles; style the steps as a plain stack.
- **Reduced motion:** glides jump instead.

## Gotchas

- **BrowserSync ghost mode** mirrors scrolling between open tabs and devices, so they fight each other's glides. Set `ghostMode: { scroll: false }`.
- **Playwright and BrowserSync:** block the BrowserSync port in tests, or the test mirrors clicks into your open browser.
- **WordPress:** don't put behaviour in inline attributes (for example Alpine); `wptexturize` rewrites `<`, `>`, `=>` and ` - ` in block output. Load this module as the block's script instead.
- **Anything else that scrolls the page** (another smooth-scroll library, `scroll-behavior: smooth` animating your own `scrollTo`) can fight the glides. The module uses `window.scrollTo` with an explicit `behavior`.

## Accessibility

- Scrolling is never blocked or hijacked: the module only acts after a scroll has ended.
- Dots are real `<button>`s with labels and `aria-current="step"`.
- Keyboard scrolling (arrows, Page Down, Space) settles like any other scroll.
- `prefers-reduced-motion` turns glides into jumps.

## Demo and tests

```bash
npm run demo   # http://127.0.0.1:8080/demo/
npm install && npx playwright install chromium
npm test       # walk-through in Chromium at 1440x900 and 1366x768 @125%, plus a header-height change
```

## License

[MIT](LICENSE) © 2026 Joan Piedra
