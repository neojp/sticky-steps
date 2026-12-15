# Changelog

## 0.1.1

- Re-measure with a `ResizeObserver` on the pin and the root instead of the window `resize` event, so layout changes without a window resize (a header or banner changing height, fonts or images loading) are picked up without scrolling.
- Crossing the `media` breakpoint drops any glide in progress.

## 0.1.0

- First version: direction-based settling, entry and exit zones, glide fix-up, dot buttons that keep only the clicked dot active, `onChange` and `sticky-steps:change`, optional base CSS, demo and Playwright test.
