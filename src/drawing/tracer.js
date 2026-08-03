// Image tracer helpers. Two modes:
//   outline    — trace the OUTLINE of every dark region (ImageTracer).
//                Best for logos, silhouettes, filled solid shapes.
//   centerline — reduce every dark shape to a 1-pixel-wide skeleton, then
//                walk it. Best for line drawings and pencil sketches.
//
// The heavy lifting runs inside a WebView that loads ImageTracer.js
// from a CDN. This file builds the HTML and normalizes the output.

const MAX_DIMENSION = 800;  // downsample larger images so skeletonization runs in reasonable time

export function buildTracerHtml(dataUrl, options = {}) {
  const opts = JSON.stringify({
    ltres: options.ltres ?? 1,
    qtres: options.qtres ?? 1,
    pathomit: options.pathomit ?? 8,
    pal: [
      { r: 0,   g: 0,   b: 0,   a: 255 },
      { r: 255, g: 255, b: 255, a: 255 },
    ],
    colorquantcycles: 1,
    numberofcolors: 2,
    mincolorratio: 0,
    strokewidth: 1,
    linefilter: false,
    scale: 1,
  });
  const threshold = options.threshold ?? 0;   // 0 = Otsu auto
  const mode = options.mode === 'outline' ? 'outline' : 'centerline';
  const maxDim = options.maxDim ?? MAX_DIMENSION;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    body { margin:0; padding:0; background:#0d1117; color:#e6edf3;
           font-family:-apple-system, sans-serif; font-size:13px; }
    #log { padding:10px; }
    .info { color:#00f0ff; margin-bottom:4px; }
    .err  { color:#ff5c5c; margin-bottom:4px; }
    .ok   { color:#00e676; margin-bottom:4px; }
  </style>
</head>
<body>
  <div id="log"><div class="info">Booting tracer…</div></div>
  <script>
    var TRACER_OPTIONS = ${opts};
    var THRESHOLD = ${threshold};
    var MODE = ${JSON.stringify(mode)};
    var MAX_DIM = ${maxDim};

    function log(msg, cls) {
      var el = document.getElementById('log');
      if (el) {
        var div = document.createElement('div');
        div.className = cls || 'info';
        div.textContent = msg;
        el.appendChild(div);
      }
      post({ type: 'log', message: msg });
    }

    function post(msg) {
      try {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(msg));
        }
      } catch (e) {}
    }

    function reportError(where, err) {
      var text = 'ERROR at ' + where + ': ' + (err && err.message ? err.message : String(err));
      log(text, 'err');
      post({ type: 'error', error: text });
    }

    // ============================================================
    // Helper: Otsu threshold
    // ============================================================
    function computeOtsu(gray) {
      var hist = new Uint32Array(256);
      for (var i = 0; i < gray.length; i++) hist[gray[i]]++;
      var total = gray.length;
      var sum = 0;
      for (var i = 0; i < 256; i++) sum += i * hist[i];
      var sumB = 0, wB = 0, wF = 0, mB, mF, max = 0, between, threshold = 128;
      for (var t = 0; t < 256; t++) {
        wB += hist[t];
        if (wB === 0) continue;
        wF = total - wB;
        if (wF === 0) break;
        sumB += t * hist[t];
        mB = sumB / wB;
        mF = (sum - sumB) / wF;
        between = wB * wF * (mB - mF) * (mB - mF);
        if (between > max) { max = between; threshold = t; }
      }
      return threshold;
    }

    // ============================================================
    // Helper: 3x3 dilation (outline mode only)
    // ============================================================
    function dilateImgd(imgd, w, h) {
      var src = new Uint8ClampedArray(imgd.data);
      var dst = imgd.data;
      for (var y = 0; y < h; y++) {
        for (var x = 0; x < w; x++) {
          var isDark = false;
          for (var dy = -1; dy <= 1 && !isDark; dy++) {
            var yy = y + dy; if (yy < 0 || yy >= h) continue;
            for (var dx = -1; dx <= 1 && !isDark; dx++) {
              var xx = x + dx; if (xx < 0 || xx >= w) continue;
              if (src[(yy * w + xx) * 4] === 0) isDark = true;
            }
          }
          var val = isDark ? 0 : 255;
          var idx = (y * w + x) * 4;
          dst[idx] = val; dst[idx+1] = val; dst[idx+2] = val; dst[idx+3] = 255;
        }
      }
    }

    // ============================================================
    // Helper: fast box blur using two 1D passes.
    // Result is the local neighborhood average per pixel.
    // ============================================================
    function boxBlur(src, w, h, radius) {
      var tmp = new Uint16Array(src.length);
      var out = new Uint8ClampedArray(src.length);
      // Horizontal pass
      for (var y = 0; y < h; y++) {
        var row = y * w;
        var sum = 0, count = 0;
        for (var x = 0; x <= radius && x < w; x++) { sum += src[row + x]; count++; }
        for (var x = 0; x < w; x++) {
          tmp[row + x] = sum / count;
          if (x + radius + 1 < w) { sum += src[row + x + radius + 1]; count++; }
          if (x - radius >= 0)    { sum -= src[row + x - radius];     count--; }
        }
      }
      // Vertical pass
      for (var x = 0; x < w; x++) {
        var sum = 0, count = 0;
        for (var y = 0; y <= radius && y < h; y++) { sum += tmp[y * w + x]; count++; }
        for (var y = 0; y < h; y++) {
          out[y * w + x] = sum / count;
          if (y + radius + 1 < h) { sum += tmp[(y + radius + 1) * w + x]; count++; }
          if (y - radius >= 0)    { sum -= tmp[(y - radius) * w + x];     count--; }
        }
      }
      return out;
    }

    // ============================================================
    // Helper: adaptive threshold. A pixel is foreground when it is
    // darker than its local average by more than 'C'. This is what
    // separates pencil marks from paper regardless of paper tone.
    // ============================================================
    function adaptiveThreshold(gray, w, h, radius, C) {
      var mean = boxBlur(gray, w, h, radius);
      var bin = new Uint8Array(gray.length);
      var darkCount = 0;
      for (var i = 0; i < gray.length; i++) {
        if (gray[i] < mean[i] - C) { bin[i] = 1; darkCount++; }
      }
      return { bin: bin, darkCount: darkCount };
    }

    // ============================================================
    // Helper: Zhang-Suen skeletonization
    // Reduces every dark region to a 1-pixel-wide skeleton.
    // Input: bin[] is Uint8Array with 0 (background) or 1 (foreground).
    // ============================================================
    function skeletonize(bin, w, h) {
      var iteration = 0;
      var changed = true;
      var maxIter = 30;

      function transitions(p2,p3,p4,p5,p6,p7,p8,p9) {
        var c = 0;
        if (p2 === 0 && p3 === 1) c++;
        if (p3 === 0 && p4 === 1) c++;
        if (p4 === 0 && p5 === 1) c++;
        if (p5 === 0 && p6 === 1) c++;
        if (p6 === 0 && p7 === 1) c++;
        if (p7 === 0 && p8 === 1) c++;
        if (p8 === 0 && p9 === 1) c++;
        if (p9 === 0 && p2 === 1) c++;
        return c;
      }

      while (changed && iteration < maxIter) {
        changed = false;
        iteration++;

        // Two sub-iterations per pass
        for (var pass = 0; pass < 2; pass++) {
          var toDelete = [];
          for (var y = 1; y < h - 1; y++) {
            for (var x = 1; x < w - 1; x++) {
              var idx = y * w + x;
              if (bin[idx] !== 1) continue;

              var p2 = bin[(y-1)*w + x];
              var p3 = bin[(y-1)*w + x+1];
              var p4 = bin[y*w + x+1];
              var p5 = bin[(y+1)*w + x+1];
              var p6 = bin[(y+1)*w + x];
              var p7 = bin[(y+1)*w + x-1];
              var p8 = bin[y*w + x-1];
              var p9 = bin[(y-1)*w + x-1];

              var b = p2+p3+p4+p5+p6+p7+p8+p9;
              if (b < 2 || b > 6) continue;
              if (transitions(p2,p3,p4,p5,p6,p7,p8,p9) !== 1) continue;

              if (pass === 0) {
                if (p2 * p4 * p6 !== 0) continue;
                if (p4 * p6 * p8 !== 0) continue;
              } else {
                if (p2 * p4 * p8 !== 0) continue;
                if (p2 * p6 * p8 !== 0) continue;
              }
              toDelete.push(idx);
            }
          }
          for (var i = 0; i < toDelete.length; i++) {
            bin[toDelete[i]] = 0;
            changed = true;
          }
        }
      }
      return iteration;
    }

    // ============================================================
    // Helper: walk a 1-pixel-wide skeleton, produce polylines.
    // Endpoints (1 neighbor) → clean stroke starts.
    // Junctions (3+ neighbors) → strokes fork here.
    // ============================================================
    function walkSkeleton(bin, w, h) {
      function nbrCount(x, y) {
        var c = 0;
        for (var dy = -1; dy <= 1; dy++) {
          var ny = y + dy; if (ny < 0 || ny >= h) continue;
          for (var dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            var nx = x + dx; if (nx < 0 || nx >= w) continue;
            if (bin[ny * w + nx] === 1) c++;
          }
        }
        return c;
      }

      var visited = new Uint8Array(bin.length);
      var strokes = [];

      function walkFrom(sx, sy) {
        var pts = [{ x: sx, y: sy }];
        visited[sy * w + sx] = 1;
        var x = sx, y = sy;
        while (true) {
          var nx = -1, ny = -1;
          // Prefer 4-connected neighbours (straight) over diagonals
          var candidates = [
            [0,-1],[1,0],[0,1],[-1,0],
            [1,-1],[1,1],[-1,1],[-1,-1]
          ];
          for (var k = 0; k < 8; k++) {
            var cx = x + candidates[k][0], cy = y + candidates[k][1];
            if (cx < 0 || cx >= w || cy < 0 || cy >= h) continue;
            var cIdx = cy * w + cx;
            if (bin[cIdx] === 1 && !visited[cIdx]) {
              nx = cx; ny = cy;
              break;
            }
          }
          if (nx === -1) break;
          x = nx; y = ny;
          pts.push({ x: x, y: y });
          visited[y * w + x] = 1;
        }
        return pts;
      }

      // Pass 1: from every endpoint (deg 1)
      for (var y = 0; y < h; y++) {
        for (var x = 0; x < w; x++) {
          var idx = y * w + x;
          if (bin[idx] !== 1 || visited[idx]) continue;
          if (nbrCount(x, y) === 1) {
            var pts = walkFrom(x, y);
            if (pts.length >= 2) strokes.push({ points: pts });
          }
        }
      }
      // Pass 2: remaining foreground pixels form closed loops — start anywhere
      for (var y = 0; y < h; y++) {
        for (var x = 0; x < w; x++) {
          var idx = y * w + x;
          if (bin[idx] !== 1 || visited[idx]) continue;
          var pts = walkFrom(x, y);
          if (pts.length >= 2) strokes.push({ points: pts });
        }
      }
      return strokes;
    }

    // ============================================================
    // Helper: merge strokes whose endpoints are within maxGap pixels.
    // The skeleton walker splits at every junction, and small gaps in
    // the original drawing create separate short strokes. This step
    // stitches them back together so the plot draws continuous lines.
    // ============================================================
    function mergeCloseStrokes(strokes, maxGap) {
      var arr = strokes.slice();
      var maxGapSq = maxGap * maxGap;

      function distSq(p, q) {
        var dx = p.x - q.x, dy = p.y - q.y;
        return dx * dx + dy * dy;
      }
      function reversePts(pts) {
        var r = new Array(pts.length);
        for (var i = 0; i < pts.length; i++) r[i] = pts[pts.length - 1 - i];
        return r;
      }

      var mergesThisPass;
      do {
        mergesThisPass = 0;
        for (var i = 0; i < arr.length; i++) {
          if (!arr[i]) continue;
          var a = arr[i].points;
          var a0 = a[0], aN = a[a.length - 1];

          for (var j = i + 1; j < arr.length; j++) {
            if (!arr[j]) continue;
            var b = arr[j].points;
            var b0 = b[0], bN = b[b.length - 1];

            var d00 = distSq(a0, b0);
            var d0N = distSq(a0, bN);
            var dN0 = distSq(aN, b0);
            var dNN = distSq(aN, bN);

            var minD = Math.min(d00, d0N, dN0, dNN);
            if (minD > maxGapSq) continue;

            var joined;
            if (minD === dN0)      joined = a.concat(b);
            else if (minD === dNN) joined = a.concat(reversePts(b));
            else if (minD === d00) joined = reversePts(a).concat(b);
            else                   joined = b.concat(a); // d0N

            arr[i] = { points: joined };
            arr[j] = null;
            a = joined;
            a0 = a[0]; aN = a[a.length - 1];
            mergesThisPass++;
          }
        }
      } while (mergesThisPass > 0);

      var out = [];
      for (var i = 0; i < arr.length; i++) if (arr[i]) out.push(arr[i]);
      return out;
    }

    // ============================================================
    // Helper: Ramer-Douglas-Peucker simplification
    // ============================================================
    function rdp(points, epsilon) {
      if (points.length < 3) return points;
      var dmax = 0, index = 0;
      var first = points[0], last = points[points.length - 1];
      for (var i = 1; i < points.length - 1; i++) {
        var d = perpDist(points[i], first, last);
        if (d > dmax) { dmax = d; index = i; }
      }
      if (dmax > epsilon) {
        var left = rdp(points.slice(0, index + 1), epsilon);
        var right = rdp(points.slice(index), epsilon);
        return left.slice(0, -1).concat(right);
      }
      return [first, last];
    }
    function perpDist(p, a, b) {
      var dx = b.x - a.x, dy = b.y - a.y;
      if (dx === 0 && dy === 0) {
        var ex = p.x - a.x, ey = p.y - a.y;
        return Math.sqrt(ex * ex + ey * ey);
      }
      var t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
      var px = a.x + t * dx, py = a.y + t * dy;
      var ex = p.x - px, ey = p.y - py;
      return Math.sqrt(ex * ex + ey * ey);
    }

    // ============================================================
    // Main entry — called by RN via injectJavaScript
    // ============================================================
    window.startTrace = function(dataUrl) {
      if (typeof ImageTracer === 'undefined' && MODE === 'outline') {
        reportError('startTrace', 'ImageTracer library not loaded (outline mode needs it)');
        return;
      }
      log('Mode: ' + MODE);
      log('Loading image…');
      try {
        ImageTracer.loadImage(dataUrl, function(canvas) {
          try {
            // Downsample if larger than MAX_DIM to keep skeletonization fast.
            if (canvas.width > MAX_DIM || canvas.height > MAX_DIM) {
              var scale = MAX_DIM / Math.max(canvas.width, canvas.height);
              var nW = Math.round(canvas.width * scale);
              var nH = Math.round(canvas.height * scale);
              var tmp = document.createElement('canvas');
              tmp.width = nW; tmp.height = nH;
              tmp.getContext('2d').drawImage(canvas, 0, 0, nW, nH);
              canvas = tmp;
              log('Downsampled to ' + nW + '×' + nH + ' for speed');
            }

            log('Image ' + canvas.width + '×' + canvas.height);
            var imgd = ImageTracer.getImgdata(canvas);
            var data = imgd.data;
            var pixels = data.length / 4;

            // Grayscale + find min/max
            var gray = new Uint8ClampedArray(pixels);
            var mn = 255, mx = 0;
            for (var i = 0, j = 0; i < data.length; i += 4, j++) {
              var g = 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
              gray[j] = g;
              if (g < mn) mn = g;
              if (g > mx) mx = g;
            }
            // Contrast stretch
            var range = mx - mn;
            if (range > 10) {
              for (var j = 0; j < pixels; j++) {
                gray[j] = Math.round((gray[j] - mn) * 255 / range);
              }
              log('Contrast stretched: [' + Math.round(mn) + '..' + Math.round(mx) + '] → [0..255]');
            }

            var strokes;
            var w = canvas.width, h = canvas.height;

            if (MODE === 'centerline') {
              // Adaptive threshold: a pixel is foreground when it's darker
              // than its local neighborhood. This isolates pen strokes from
              // paper tone/vignette that global thresholds get wrong.
              var radius = Math.max(6, Math.round(Math.min(w, h) / 60));
              var C = 12;
              var at = adaptiveThreshold(gray, w, h, radius, C);
              var bin = at.bin;

              // Trim ~4% margin: anything picked up right at the edge of the
              // image is almost always paper border, photo edge, or shadow —
              // not part of the drawing itself.
              var margin = Math.round(Math.min(w, h) * 0.04);
              var trimmedCount = 0;
              for (var y = 0; y < h; y++) {
                for (var x = 0; x < w; x++) {
                  if (x < margin || x >= w - margin || y < margin || y >= h - margin) {
                    if (bin[y * w + x] === 1) { bin[y * w + x] = 0; trimmedCount++; }
                  }
                }
              }
              at.darkCount -= trimmedCount;
              if (trimmedCount > 0) log('Trimmed ' + margin + 'px border (' + trimmedCount + ' pixels)');

              var darkPct = Math.round(100 * at.darkCount / pixels);
              log('Adaptive threshold: r=' + radius + ' C=' + C + ' → ' + darkPct + '% foreground');
              if (at.darkCount < 100) {
                reportError('adaptive', 'Almost nothing to trace. Try Outline mode or a higher-contrast image.');
                return;
              }

              // Write intermediate binary to imgd for preview.
              for (var j = 0; j < pixels; j++) {
                var v = bin[j] === 1 ? 0 : 255;
                data[j*4] = v; data[j*4+1] = v; data[j*4+2] = v; data[j*4+3] = 255;
              }

              var iters = skeletonize(bin, w, h);
              log('Skeletonized (' + iters + ' iterations)');

              // Write skeleton back into imgd for the "what tracer sees" preview.
              for (var j = 0; j < pixels; j++) {
                var v = bin[j] === 1 ? 0 : 255;
                data[j*4] = v; data[j*4+1] = v; data[j*4+2] = v; data[j*4+3] = 255;
              }
              sendBinaryPreview(canvas, imgd);

              strokes = walkSkeleton(bin, w, h);
              log('Walked skeleton: ' + strokes.length + ' raw strokes');

              // Stitch strokes whose endpoints are within a few pixels —
              // recovers the connectivity that the walker broke at junctions
              // and that small drawing gaps introduced.
              var beforeMerge = strokes.length;
              strokes = mergeCloseStrokes(strokes, 6);
              log('Merged nearby endpoints: ' + beforeMerge + ' → ' + strokes.length + ' strokes');
            } else {
              // Outline mode uses global Otsu — works for solid shapes.
              var actualThresh = THRESHOLD || computeOtsu(gray);
              log(THRESHOLD ? ('Threshold: ' + actualThresh) : ('Otsu threshold: ' + actualThresh));

              var darkCount = 0;
              for (var i = 0, j = 0; i < data.length; i += 4, j++) {
                var bw = gray[j] > actualThresh ? 255 : 0;
                data[i] = bw; data[i+1] = bw; data[i+2] = bw; data[i+3] = 255;
                if (bw === 0) darkCount++;
              }
              var darkPct = Math.round(100 * darkCount / pixels);
              log('Binarized: ' + darkPct + '% dark');
              if (darkPct < 1) {
                reportError('binarize', 'Threshold too strict. Try "Light" or "Everything".');
                return;
              }
              if (darkPct > 90) {
                reportError('binarize', 'Threshold too broad. Try "Balanced" or a darker option.');
                return;
              }

              dilateImgd(imgd, w, h);
              sendBinaryPreview(canvas, imgd);
              log('Tracing outlines…');
              var td = ImageTracer.imagedataToTracedata(imgd, TRACER_OPTIONS);

              strokes = [];
              (td.layers || []).forEach(function(layer) {
                var paths = Array.isArray(layer) ? layer : (layer.paths || []);
                paths.forEach(function(path) {
                  var points = [];
                  (path.segments || []).forEach(function(seg, i) {
                    if (i === 0 && seg.x1 !== undefined && seg.y1 !== undefined) {
                      points.push({ x: seg.x1, y: seg.y1 });
                    }
                    if (seg.type === 'L') points.push({ x: seg.x2, y: seg.y2 });
                    else if (seg.type === 'Q') points.push({ x: seg.x3, y: seg.y3 });
                  });
                  if (points.length >= 2) strokes.push({ points: points });
                });
              });
              log('Outlines: ' + strokes.length + ' raw strokes');
            }

            // Common post-processing: filter, RDP, cap
            var MIN_POINTS = 10;
            var MAX_STROKES = 400;
            strokes = strokes.filter(function(s) { return s.points.length >= MIN_POINTS; });
            log('After noise filter (>=' + MIN_POINTS + ' pts): ' + strokes.length);

            var beforePts = 0, afterPts = 0;
            strokes = strokes.map(function(s) {
              beforePts += s.points.length;
              var simplified = rdp(s.points, 1.5);
              afterPts += simplified.length;
              return { points: simplified };
            });
            log('Simplified (RDP): ' + beforePts + ' → ' + afterPts + ' points');

            strokes.sort(function(a, b) { return b.points.length - a.points.length; });
            if (strokes.length > MAX_STROKES) {
              log('Capping at ' + MAX_STROKES + ' longest strokes');
              strokes = strokes.slice(0, MAX_STROKES);
            }
            var finalPts = strokes.reduce(function(n, s) { return n + s.points.length; }, 0);
            log('Kept ' + strokes.length + ' strokes / ' + finalPts + ' points', 'ok');

            log('Posting to app…');
            post({
              type: 'traced',
              strokes: strokes,
              width: canvas.width,
              height: canvas.height,
            });
          } catch (err) {
            reportError('trace', err);
          }
        });
      } catch (err) {
        reportError('loadImage', err);
      }
    };

    function sendBinaryPreview(canvas, imgd) {
      try {
        var ctx = canvas.getContext('2d');
        ctx.putImageData(imgd, 0, 0);
        post({ type: 'binary-preview', dataUrl: canvas.toDataURL('image/png') });
      } catch (e) {}
    }

    // Signal to RN that the page and ImageTracer script are ready.
    function checkReady() {
      if (typeof ImageTracer !== 'undefined') {
        log('ImageTracer ready', 'ok');
        post({ type: 'ready' });
      } else {
        setTimeout(checkReady, 200);
      }
    }
    checkReady();

    window.onerror = function(msg, src, line) {
      reportError('window', msg + ' (line ' + line + ')');
    };
  </script>
  <script
    src="https://cdn.jsdelivr.net/npm/imagetracerjs@1.2.6/imagetracer_v1.2.6.min.js"
    onerror="reportError('CDN', 'Failed to load ImageTracer from CDN — check internet')">
  </script>
</body>
</html>`;
}

// Scale traced strokes to fit inside paperWidth x paperHeight (mm),
// keeping aspect ratio and flipping Y (image Y goes down, plotter Y up).
export function fitStrokesToPaper(strokes, imgWidth, imgHeight, paperWidth = 100, paperHeight = 100) {
  if (imgWidth <= 0 || imgHeight <= 0 || strokes.length === 0) return [];
  const scale = Math.min(paperWidth / imgWidth, paperHeight / imgHeight);
  const outW = imgWidth * scale;
  const outH = imgHeight * scale;
  const offsetX = (paperWidth - outW) / 2;
  const offsetY = (paperHeight - outH) / 2;
  return strokes.map(s => ({
    points: s.points.map(p => ({
      x: offsetX + p.x * scale,
      y: offsetY + (imgHeight - p.y) * scale,
    })),
  }));
}

export function countTracedPoints(strokes) {
  return strokes.reduce((n, s) => n + s.points.length, 0);
}
