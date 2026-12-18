// Numbered frame & chassis diagram, drawn per body type (top view, front of the car at the top).
// The 22 numbered points are the same for every car (see CHASSIS_POINTS); only the outline and where the points sit change.
export const FRAME_TYPES = {
  sedan: { w: 80, a: 225, c: 495, rear: 700, label: 'Sedan' },
  hatchback: { w: 78, a: 225, c: 560, rear: 690, label: 'Hatchback' },
  suv: { w: 90, a: 235, c: 590, rear: 700, label: 'SUV' },
  coupe: { w: 80, a: 250, c: 480, rear: 700, label: 'Coupe / convertible' },
  pickup: { w: 88, a: 235, c: 440, rear: 720, label: 'Pickup', bed: true },
  van: { w: 90, a: 200, c: 640, rear: 720, label: 'Van' },
};
export const frameTypeOf = (vehicleType) => {
  const t = String(vehicleType ?? '').toLowerCase();
  if (t.includes('hatch')) return 'hatchback';
  if (t.includes('suv')) return 'suv';
  if (t.includes('coupe') || t.includes('convert') || t.includes('sport')) return 'coupe';
  if (t.includes('pick')) return 'pickup';
  if (t.includes('van') || t.includes('mpv')) return 'van';
  return 'sedan';
};

export const FRAME_VIEW = { w: 360, h: 760 };
const CX = 180; const TOP = 30;

// marker centre of each numbered point
export function framePoints(type) {
  const { w, a, c, rear } = FRAME_TYPES[type] ?? FRAME_TYPES.sedan;
  const F = a - TOP; const L = c - a;
  const f = (t) => TOP + t * F; const k = (t) => a + t * L;
  return {
    1: [CX, f(0.1)], 6: [CX + 0.42 * w, f(0.28)], 3: [CX - w + 14, f(0.3)], 2: [CX - 0.42 * w, f(0.5)],
    4: [CX + w - 14, f(0.66)], 5: [CX - 0.3 * w, f(0.84)], 7: [CX - w + 14, f(0.64)],
    8: [CX - w + 8, k(0)], 18: [CX - w + 8, k(0.2)], 17: [CX - w + 8, k(0.43)], 10: [CX - w + 8, k(0.7)], 13: [CX - w + 8, k(0.96)],
    22: [CX + w - 8, k(0.2)], 20: [CX + w - 8, k(0.43)], 21: [CX + w - 8, k(0.7)], 14: [CX + w - 8, k(0.96)],
    9: [CX - 0.34 * w, k(0.1)], 19: [CX + 0.1 * w, k(0.27)], 15: [CX - 0.4 * w, k(0.48)], 11: [CX + 0.42 * w, k(0.5)],
    12: [CX, k(0.74)], 16: [CX, c + (rear - c) * 0.45],
  };
}

const INK = '#2b2f4a'; const BODY = '#f3f4fa';
export const APP_COLOURS = { none: '#ffffff', ok: '#2e9e5b', na: '#f2b90f', bad: '#e0312c', ring: '#3a2a8c' };
export const PDF_COLOURS = { none: '#111111', ok: '#111111', na: '#ffd633', bad: '#e51919', ring: '#111111' };

// states: { [n]: 'ok' | 'na' | 'bad' } (missing = not answered yet)
export function frameSvg(type, states = {}, { colours = APP_COLOURS, markers = true, radius = 13 } = {}) {
  const T = FRAME_TYPES[type] ?? FRAME_TYPES.sedan;
  const { w, a, c, rear } = T;
  const x0 = CX - w; const x1 = CX + w; const mid = (a + c) / 2;
  const front = TOP;
  const body = `M${x0 + 14},${front + 8} Q${CX},${front - 12} ${x1 - 14},${front + 8} L${x1 + 4},${a - 30} L${x1},${a} L${x1},${rear - 36} Q${x1},${rear} ${x1 - 24},${rear} L${x0 + 24},${rear} Q${x0},${rear} ${x0},${rear - 36} L${x0},${a} L${x0 - 4},${a - 30} Z`;
  const wheel = (x, y) => `<rect x="${x}" y="${y}" width="16" height="56" rx="6" fill="${INK}"/>`;
  const fy = front + (a - front) * 0.42 - 28; const ry = c - (c - a) * 0.12 + (rear - c) * 0.1 - 20;
  const lines = [
    // frame rails and cross members
    `<path d="M${CX - w * 0.55},${front + 26} V${rear - 14} M${CX + w * 0.55},${front + 26} V${rear - 14}" stroke="${INK}" stroke-width="3" fill="none"/>`,
    `<path d="M${CX - w * 0.55},${front + 26} H${CX + w * 0.55} M${CX - w * 0.55},${a - 6} H${CX + w * 0.55} M${CX - w * 0.55},${mid} H${CX + w * 0.55} M${CX - w * 0.55},${c} H${CX + w * 0.55} M${CX - w * 0.55},${rear - 14} H${CX + w * 0.55}" stroke="${INK}" stroke-width="2" fill="none" opacity=".75"/>`,
    // engine bay + shock towers
    `<rect x="${x0 + 14}" y="${front + 18}" width="${2 * w - 28}" height="${a - front - 40}" rx="8" fill="none" stroke="${INK}" stroke-width="1.5"/>`,
    `<circle cx="${CX - w * 0.55}" cy="${front + (a - front) * 0.78}" r="10" fill="none" stroke="${INK}" stroke-width="1.5"/><circle cx="${CX + w * 0.55}" cy="${front + (a - front) * 0.78}" r="10" fill="none" stroke="${INK}" stroke-width="1.5"/>`,
    // cabin: A, B, C pillars and the roof outline
    `<path d="M${x0},${a} L${x0 + 12},${a + 22} H${x1 - 12} L${x1},${a} M${x0 + 12},${a + 22} V${c - 22} M${x1 - 12},${a + 22} V${c - 22} M${x0},${c} L${x0 + 12},${c - 22} H${x1 - 12} L${x1},${c} M${x0},${mid} H${x1}" stroke="${INK}" stroke-width="1.6" fill="none"/>`,
    `<rect x="${CX - w * 0.55}" y="${a + 30}" width="${w * 1.1}" height="${c - a - 60}" rx="14" fill="#ffffff" opacity=".7" stroke="${INK}" stroke-width="1" stroke-dasharray="4 4"/>`,
  ];
  if (T.bed) lines.push(`<rect x="${x0 + 10}" y="${c + 12}" width="${2 * w - 20}" height="${rear - c - 26}" rx="6" fill="none" stroke="${INK}" stroke-width="2"/><path d="M${x0 + 10},${c + 70} H${x1 - 10}" stroke="${INK}" stroke-width="1" opacity=".5"/>`);
  else lines.push(`<rect x="${x0 + 14}" y="${c + 12}" width="${2 * w - 28}" height="${rear - c - 28}" rx="8" fill="none" stroke="${INK}" stroke-width="1.5"/>`);
  let marks = '';
  if (markers) {
    const pts = framePoints(type);
    marks = Object.entries(pts).map(([n, [x, y]]) => {
      const st = states[n];
      const fill = colours[st ?? 'none'] ?? colours.none;
      const txt = st === 'na' ? '#1d1d2b' : (st || colours.none !== '#ffffff') ? '#ffffff' : colours.ring;
      return `<g data-n="${n}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${radius}" fill="${fill}" stroke="${colours.ring}" stroke-width="2"/><text x="${x.toFixed(1)}" y="${(y + 4.5).toFixed(1)}" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="${radius < 12 ? 11 : 13}" font-weight="700" fill="${txt}">${n}</text></g>`;
    }).join('');
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${FRAME_VIEW.w} ${FRAME_VIEW.h}" width="${FRAME_VIEW.w}" height="${FRAME_VIEW.h}">`
    + `<rect width="100%" height="100%" fill="#ffffff"/>${wheel(x0 - 10, fy)}${wheel(x1 - 6, fy)}${wheel(x0 - 10, ry)}${wheel(x1 - 6, ry)}`
    + `<path d="${body}" fill="${BODY}" stroke="${INK}" stroke-width="2.5"/>${lines.join('')}${marks}</svg>`;
}
