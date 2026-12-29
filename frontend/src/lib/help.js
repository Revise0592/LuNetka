// Where the bubble of a "?" help button goes (components/Help.svelte): pure, tested
// by tests/help.test.js. Rectangles are viewport coordinates (getBoundingClientRect).

const GAP = 6; // between the button and the bubble
const EDGE = 8; // kept free at the window's edges

/** Under the button, its left edge on the button's; moved left when it would leave the
 *  window on the right, and above the button when there is no room below. */
export function bubblePlace(button, bubble, win) {
  let left = Math.min(button.left, win.width - EDGE - bubble.width);
  left = Math.max(EDGE, left);
  let top = button.bottom + GAP;
  if (top + bubble.height > win.height - EDGE && button.top - GAP - bubble.height >= EDGE) {
    top = button.top - GAP - bubble.height;
  }
  return { left: Math.round(left), top: Math.round(top) };
}
