// Preset shape generators. Each returns strokes in mm-space, ready for
// mmStrokesToCommands. Coordinates match the plotter's paper: origin
// (0,0) at bottom-left, positive X right, positive Y up.

// Circle: n evenly-spaced points around the circumference, closed back
// to the start. `size` is the DIAMETER, matching square/star's convention.
export function circle(cx, cy, size, points = 60) {
  const radius = size / 2;
  const pts = [];
  for (let i = 0; i <= points; i++) {
    const a = (i / points) * Math.PI * 2;
    pts.push({
      x: cx + radius * Math.cos(a),
      y: cy + radius * Math.sin(a),
    });
  }
  return [{ points: pts }];
}

// Square: four corners, closed back to the start.
export function square(cx, cy, size) {
  const h = size / 2;
  return [{
    points: [
      { x: cx - h, y: cy - h },
      { x: cx + h, y: cy - h },
      { x: cx + h, y: cy + h },
      { x: cx - h, y: cy + h },
      { x: cx - h, y: cy - h },
    ],
  }];
}

// Star: 2N points alternating between outer and inner radius. N=5 gives
// a classic 5-point star.
export function star(cx, cy, size, spikes = 5) {
  const outer = size / 2;
  const inner = outer * 0.4;
  const pts = [];
  const total = spikes * 2;
  for (let i = 0; i <= total; i++) {
    const r = i % 2 === 0 ? outer : inner;
    // -PI/2 rotates so the first spike points up
    const a = (i / total) * Math.PI * 2 - Math.PI / 2;
    pts.push({
      x: cx + r * Math.cos(a),
      y: cy + r * Math.sin(a),
    });
  }
  return [{ points: pts }];
}

// Archimedean spiral: radius grows linearly with angle. Starts at the
// center and spirals outward for `turns` full rotations.
export function spiral(cx, cy, size, turns = 3) {
  const maxR = size / 2;
  const stepsPerTurn = 60;
  const total = turns * stepsPerTurn;
  const pts = [];
  for (let i = 0; i <= total; i++) {
    const t = i / total;
    const a = t * turns * Math.PI * 2;
    const r = t * maxR;
    pts.push({
      x: cx + r * Math.cos(a),
      y: cy + r * Math.sin(a),
    });
  }
  return [{ points: pts }];
}

// Metadata for the UI cards — keeps the screen code data-driven.
export const PRESETS = [
  { key: 'circle', name: 'Circle', generate: circle },
  { key: 'square', name: 'Square', generate: square },
  { key: 'star',   name: 'Star',   generate: star },
  { key: 'spiral', name: 'Spiral', generate: spiral },
];
