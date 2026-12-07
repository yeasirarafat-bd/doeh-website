/* DOEH image compression, runs in the editor's browser before upload.
   Resizes to the largest size for the chosen use, converts to WebP, keeps transparency,
   never enlarges, and lowers quality only if the file is still too big.
   Exposes window.DOEHCompress. */
(function () {
  var RULES = {
    faculty:   { maxEdge: 800,  maxBytes: 150 * 1024, fit: 'cover' },
    leadership:{ maxEdge: 800,  maxBytes: 150 * 1024, fit: 'cover' },
    partner:   { maxEdge: 600,  maxBytes: 80 * 1024,  fit: 'contain' },
    news:      { maxEdge: 1600, maxBytes: 300 * 1024, fit: 'cover' },
    event:     { maxEdge: 1600, maxBytes: 300 * 1024, fit: 'cover' },
    album:     { maxEdge: 1200, maxBytes: 250 * 1024, fit: 'cover' },
    gallery:   { maxEdge: 1800, maxBytes: 350 * 1024, fit: 'contain' },
    hero:      { maxEdge: 2400, maxBytes: 400 * 1024, fit: 'cover' },
    single:    { maxEdge: 1600, maxBytes: 300 * 1024, fit: 'contain' }
  };
  var QUALITY_STEPS = [0.82, 0.72, 0.62, 0.52];

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('This file could not be read as an image.')); };
      img.src = url;
    });
  }

  function toBlob(canvas, type, quality) {
    return new Promise(function (resolve) { canvas.toBlob(resolve, type, quality); });
  }

  function baseName(name) {
    return String(name || 'image').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9-_]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'image';
  }

  /* Returns { blob, name, width, height, bytes, originalBytes, quality, skipped }.
     rule is a key of RULES, or an object with maxEdge and maxBytes. */
  function compress(file, rule) {
    var r = typeof rule === 'string' ? RULES[rule] : rule;
    if (!r) return Promise.reject(new Error('Unknown image use: ' + rule));
    var type = (file.type || '').toLowerCase();
    // Vector and animated files are kept exactly as they are.
    if (type === 'image/svg+xml' || type === 'image/gif') {
      return Promise.resolve({ blob: file, name: file.name, width: null, height: null,
        bytes: file.size, originalBytes: file.size, quality: null, skipped: true });
    }
    return loadImage(file).then(function (img) {
      var w = img.naturalWidth, h = img.naturalHeight;
      var scale = Math.min(1, r.maxEdge / Math.max(w, h));
      var tw = Math.max(1, Math.round(w * scale)), th = Math.max(1, Math.round(h * scale));
      var canvas = document.createElement('canvas');
      canvas.width = tw; canvas.height = th;
      var ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, tw, th); // keeps transparent areas transparent
      ctx.drawImage(img, 0, 0, tw, th);

      function tryStep(i) {
        return toBlob(canvas, 'image/webp', QUALITY_STEPS[i]).then(function (blob) {
          if (!blob) throw new Error('This browser cannot save WebP images. Please use Chrome, Edge, or Firefox.');
          if (blob.size <= r.maxBytes || i === QUALITY_STEPS.length - 1) {
            return { blob: blob, name: baseName(file.name) + '.webp', width: tw, height: th,
              bytes: blob.size, originalBytes: file.size, quality: QUALITY_STEPS[i], skipped: false,
              overLimit: blob.size > r.maxBytes };
          }
          return tryStep(i + 1);
        });
      }
      return tryStep(0);
    });
  }

  window.DOEHCompress = { rules: RULES, compress: compress };
})();
