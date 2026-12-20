/*
  Progress ring. A circle's outline is "dashed" with one dash as long as the
  whole circumference; shifting it with stroke-dashoffset reveals only part of
  it. CSS transitions the offset, which is what makes the ring fill smoothly.
*/
import { raw } from './dom.js';

export function ringSVG(fraction, size = 64, stroke = 7) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const mid = size / 2;
  return raw(`<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle class="track" cx="${mid}" cy="${mid}" r="${r}" stroke-width="${stroke}"/>
    <circle class="val" cx="${mid}" cy="${mid}" r="${r}" stroke-width="${stroke}"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - fraction)}" ${fraction <= 0 ? 'opacity="0"' : ''}/>
  </svg>`);
}

export function setRing(svgEl, fraction) {
  const val = svgEl?.querySelector('.val');
  if (!val) return;
  const c = parseFloat(val.getAttribute('stroke-dasharray'));
  val.style.opacity = fraction <= 0 ? 0 : 1; // a round cap would show a dot at 0%
  val.style.strokeDashoffset = c * (1 - fraction);
}
