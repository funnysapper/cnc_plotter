// Image tracer helpers. The heavy lifting is done inside a WebView that
// loads ImageTracer.js from a CDN and processes the image. This file
// builds the HTML and normalizes the WebView's output.
//
// We use ImageTracer.loadImage + imagedataToTracedata (two-step) instead
// of imageToTracedata (one-step) because the two-step version is more
// reliable across ImageTracer versions and gives us more control.

export function buildTracerHtml(dataUrl, options = {}) {
  // pal forces ImageTracer to use only black and white (no K-means).
  // Lower pathomit keeps pencil-mark details that were being filtered out.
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
  const threshold = options.threshold ?? 140;

  // The image data URL is passed via injectJavaScript() from RN after the
  // page loads. That way we avoid embedding a huge string in the HTML.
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

    // Called by React Native via injectJavaScript once the page is ready
    // and the image is available.
    window.startTrace = function(dataUrl) {
      if (typeof ImageTracer === 'undefined') {
        reportError('startTrace', 'ImageTracer library not loaded');
        return;
      }
      log('Loading image…');
      try {
        ImageTracer.loadImage(dataUrl, function(canvas) {
          try {
            log('Image loaded (' + canvas.width + ' × ' + canvas.height + ')');
            var imgd = ImageTracer.getImgdata(canvas);
            var data = imgd.data;
            var pixels = data.length / 4;

            // Step 1: grayscale, find min/max for contrast stretch.
            var gray = new Uint8ClampedArray(pixels);
            var min = 255, max = 0;
            for (var i = 0, j = 0; i < data.length; i += 4, j++) {
              var g = 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
              gray[j] = g;
              if (g < min) min = g;
              if (g > max) max = g;
            }

            // Step 2: contrast stretch — remap [min..max] to [0..255].
            // Handles pencil sketches taken under uneven light.
            var range = max - min;
            if (range > 10) {
              log('Stretching contrast: [' + Math.round(min) + '..' + Math.round(max) + '] → [0..255]');
              for (var j = 0; j < pixels; j++) {
                gray[j] = Math.round((gray[j] - min) * 255 / range);
              }
            } else {
              log('Image is very flat (range=' + range + '); skipping stretch');
            }

            // Step 3: pick threshold. If THRESHOLD is 0/auto, use Otsu.
            var actualThresh;
            if (!THRESHOLD || THRESHOLD === 0) {
              actualThresh = computeOtsu(gray);
              log('Auto threshold (Otsu): ' + actualThresh);
            } else {
              actualThresh = THRESHOLD;
              log('Manual threshold: ' + actualThresh);
            }

            // Step 4: binarize using the stretched grayscale.
            var darkCount = 0;
            for (var i = 0, j = 0; i < data.length; i += 4, j++) {
              var bw = gray[j] > actualThresh ? 255 : 0;
              data[i] = bw; data[i+1] = bw; data[i+2] = bw; data[i+3] = 255;
              if (bw === 0) darkCount++;
            }
            var darkPct = Math.round(100 * darkCount / pixels);
            log('Binarized: ' + darkPct + '% dark pixels');
            if (darkPct < 1) {
              reportError('binarize', 'This detail level is too strict for your image. Try "Light" or "Everything".');
              return;
            }
            if (darkPct > 90) {
              reportError('binarize', 'This detail level is too broad for your image. Try "Balanced" or a darker option.');
              return;
            }

            // Step 5: dilate — thicken dark regions so nearby fragments merge
            // into continuous shapes. Also cleans up single-pixel speckles.
            dilate(imgd, canvas.width, canvas.height);
            log('Dilated (fragments joined, speckles removed)');

            // Save binary preview so RN can display it.
            var ctx = canvas.getContext('2d');
            ctx.putImageData(imgd, 0, 0);
            try {
              var previewUrl = canvas.toDataURL('image/png');
              post({ type: 'binary-preview', dataUrl: previewUrl });
            } catch (e) { /* toDataURL can fail on tainted canvas — non-fatal */ }
            imgd = ctx.getImageData(0, 0, canvas.width, canvas.height);

            log('Tracing…');
            var td = ImageTracer.imagedataToTracedata(imgd, TRACER_OPTIONS);
            log('Trace done, extracting strokes…', 'ok');

            var strokes = [];
            var totalPaths = 0;
            var totalSegments = 0;
            (td.layers || []).forEach(function(layer) {
              // In ImageTracer 1.2.x, each layer is an ARRAY of paths.
              // Older/other versions used layer.paths — support both.
              var paths = Array.isArray(layer) ? layer : (layer.paths || []);
              paths.forEach(function(path) {
                totalPaths++;
                var points = [];
                (path.segments || []).forEach(function(seg, i) {
                  totalSegments++;
                  // Include the start point of the very first segment
                  if (i === 0 && seg.x1 !== undefined && seg.y1 !== undefined) {
                    points.push({ x: seg.x1, y: seg.y1 });
                  }
                  if (seg.type === 'L') {
                    points.push({ x: seg.x2, y: seg.y2 });
                  } else if (seg.type === 'Q') {
                    points.push({ x: seg.x3, y: seg.y3 });
                  }
                });
                if (points.length >= 2) strokes.push({ points: points });
              });
            });

            log('Layers:' + (td.layers || []).length + ' Paths:' + totalPaths + ' Segments:' + totalSegments);
            log('Raw strokes: ' + strokes.length);

            // First pass: drop tiny fragments (usually noise / dots).
            var MIN_POINTS = 10;
            var MAX_STROKES = 400;
            var filtered = strokes.filter(function(s) { return s.points.length >= MIN_POINTS; });
            log('After noise filter (>=' + MIN_POINTS + ' pts): ' + filtered.length);

            // Second pass: Ramer-Douglas-Peucker on each stroke. epsilon=1.5
            // pixels keeps the shape but strips ~70-90% of redundant points.
            var totalBefore = 0, totalAfter = 0;
            filtered = filtered.map(function(s) {
              totalBefore += s.points.length;
              var simplified = rdp(s.points, 1.5);
              totalAfter += simplified.length;
              return { points: simplified };
            });
            log('Simplified (RDP): ' + totalBefore + ' → ' + totalAfter + ' points');

            filtered.sort(function(a, b) { return b.points.length - a.points.length; });
            if (filtered.length > MAX_STROKES) {
              log('Capping at ' + MAX_STROKES + ' longest strokes (had ' + filtered.length + ')');
              filtered = filtered.slice(0, MAX_STROKES);
            }
            var finalPoints = filtered.reduce(function(n, s) { return n + s.points.length; }, 0);
            log('Kept ' + filtered.length + ' strokes / ' + finalPoints + ' points', 'ok');

            log('Posting to app…');
            post({
              type: 'traced',
              strokes: filtered,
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

    // Otsu's method: find the threshold that best separates the histogram
    // into two classes. Removes the need to guess a threshold.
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

    // 3x3 dilation: any dark pixel spreads to its 8 neighbours. Joins
    // fragments that ImageTracer would otherwise trace as separate paths.
    function dilate(imgd, w, h) {
      var src = new Uint8ClampedArray(imgd.data);
      var dst = imgd.data;
      for (var y = 0; y < h; y++) {
        for (var x = 0; x < w; x++) {
          var isDark = false;
          for (var dy = -1; dy <= 1 && !isDark; dy++) {
            var yy = y + dy;
            if (yy < 0 || yy >= h) continue;
            for (var dx = -1; dx <= 1 && !isDark; dx++) {
              var xx = x + dx;
              if (xx < 0 || xx >= w) continue;
              if (src[(yy * w + xx) * 4] === 0) isDark = true;
            }
          }
          var val = isDark ? 0 : 255;
          var idx = (y * w + x) * 4;
          dst[idx] = val; dst[idx+1] = val; dst[idx+2] = val; dst[idx+3] = 255;
        }
      }
    }

    // Ramer-Douglas-Peucker: throws away points that are close to the
    // straight line between their neighbours. Preserves shape, cuts points.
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

    // Otsu's method — picks the threshold that best separates dark and
    // light pixels in the image, based on its histogram.
    function computeOtsu(gray) {
      var hist = new Uint32Array(256);
      for (var i = 0; i < gray.length; i++) hist[gray[i]]++;
      var total = gray.length;
      var sum = 0;
      for (var i = 0; i < 256; i++) sum += i * hist[i];
      var sumB = 0, wB = 0, wF = 0, mB, mF, maxVar = 0, threshold = 128;
      for (var t = 0; t < 256; t++) {
        wB += hist[t];
        if (wB === 0) continue;
        wF = total - wB;
        if (wF === 0) break;
        sumB += t * hist[t];
        mB = sumB / wB;
        mF = (sum - sumB) / wF;
        var v = wB * wF * (mB - mF) * (mB - mF);
        if (v > maxVar) { maxVar = v; threshold = t; }
      }
      return threshold;
    }

    // Global error catcher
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

// Count total points across all strokes.
export function countTracedPoints(strokes) {
  return strokes.reduce((n, s) => n + s.points.length, 0);
}
