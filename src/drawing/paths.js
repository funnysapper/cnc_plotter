// Drawing helpers: sampling points as the finger moves, converting
// screen strokes into plotter commands, and building SVG path strings
// so we can render what the user drew.

// Only keep points that are at least this many screen pixels from the
// previous point. Cuts the raw touch-event flood down to something the
// plotter can actually plot.
const MIN_POINT_SPACING_PX = 5;

// Given the current stroke's points and a new candidate point, decide
// whether to append it. Returns the (possibly-updated) points array.
export function samplePoint(points, x, y) {
  if (points.length === 0) return [{ x, y }];
  const last = points[points.length - 1];
  const dx = x - last.x;
  const dy = y - last.y;
  if (dx * dx + dy * dy < MIN_POINT_SPACING_PX * MIN_POINT_SPACING_PX) {
    return points;
  }
  return [...points, { x, y }];
}

// Build an SVG "d" attribute for a stroke's polyline.
export function strokeToSvgPath(points) {
  if (points.length === 0) return '';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    d += ` L ${points[i].x} ${points[i].y}`;
  }
  return d;
}

// Turn a list of strokes (in screen pixels) into a command list for
// the plotter, in millimeters. The canvas maps to a paper of
// paperWidth x paperHeight mm; Y is flipped because screen Y goes
// down while plotter Y goes up.
export function strokesToCommands(strokes, canvasWidth, canvasHeight, paperWidth = 100, paperHeight = 100) {
  if (canvasWidth <= 0 || canvasHeight <= 0) return [];
  const mmPerPxX = paperWidth / canvasWidth;
  const mmPerPxY = paperHeight / canvasHeight;

  const cmds = ['P 0']; // start with pen up
  for (const stroke of strokes) {
    if (stroke.points.length < 2) continue;
    const first = stroke.points[0];
    // Move to start with pen up
    cmds.push(fmtMove(first, canvasHeight, mmPerPxX, mmPerPxY));
    cmds.push('P 1');
    // Draw the rest
    for (let i = 1; i < stroke.points.length; i++) {
      cmds.push(fmtMove(stroke.points[i], canvasHeight, mmPerPxX, mmPerPxY));
    }
    cmds.push('P 0');
  }
  cmds.push('H'); // go home when done
  return cmds;
}

function fmtMove(p, canvasHeight, mmPerPxX, mmPerPxY) {
  const xMm = (p.x * mmPerPxX).toFixed(2);
  const yMm = ((canvasHeight - p.y) * mmPerPxY).toFixed(2);
  return `M ${xMm} ${yMm}`;
}

// Total point count across all strokes (for the "N points" UI label).
export function countPoints(strokes) {
  return strokes.reduce((sum, s) => sum + s.points.length, 0);
}

// For strokes already in mm-space (like our preset shapes) — skip the
// pixel-to-mm conversion, but still add P 0/P 1 fencing and the H home.
export function mmStrokesToCommands(strokes) {
  const cmds = ['P 0'];
  for (const stroke of strokes) {
    if (stroke.points.length < 2) continue;
    const first = stroke.points[0];
    cmds.push(`M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`);
    cmds.push('P 1');
    for (let i = 1; i < stroke.points.length; i++) {
      const p = stroke.points[i];
      cmds.push(`M ${p.x.toFixed(2)} ${p.y.toFixed(2)}`);
    }
    cmds.push('P 0');
  }
  cmds.push('H');
  return cmds;
}
