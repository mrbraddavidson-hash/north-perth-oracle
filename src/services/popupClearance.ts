// Boxes drawn over the map (radar loop, map-style bar, map buttons) carry data-map-overlay.
// A pop-up opened under one of them gets moved clear of it.

/** Vertical pan (px, panBy sign: positive moves content up) that keeps `r` clear of map overlays. */
export function overlayClearance(r: DOMRect, mapBox: DOMRect, margin = 8): number {
  let dy = 0;
  document.querySelectorAll<HTMLElement>('[data-map-overlay]').forEach((el) => {
    const o = el.getBoundingClientRect();
    if (!o.width || !o.height) return;
    const overlapsX = o.left < r.right && o.right > r.left;
    const overlapsY = o.top < r.bottom && o.bottom > r.top;
    if (!overlapsX || !overlapsY) return;
    if (o.top + o.height / 2 > r.top + r.height / 2) dy = Math.max(dy, r.bottom - o.top + margin); // box below: move up
    else dy = Math.min(dy, r.top - o.bottom - margin); // box above: move down
  });
  // Never push the top of the pop-up off the map
  if (dy > 0) dy = Math.max(0, Math.min(dy, r.top - mapBox.top - margin));
  return dy;
}

const overlaps = (o: DOMRect, r: DOMRect) => o.width > 0 && o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top;

/** When a pop-up still can't clear a map box (short screens), fade that box out until the pop-up closes. */
export function fadeOverlaysUnder(popupEl: HTMLElement | null | undefined): void {
  if (!popupEl) return;
  const r = popupEl.getBoundingClientRect();
  document.querySelectorAll<HTMLElement>('[data-map-overlay]').forEach((el) => {
    if (overlaps(el.getBoundingClientRect(), r)) el.dataset.underPopup = '';
  });
}

export function restoreOverlays(): void {
  document.querySelectorAll<HTMLElement>('[data-under-popup]').forEach((el) => delete el.dataset.underPopup);
}
