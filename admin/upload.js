/* DOEH: add many photos to a Gallery album from one page.
   Uses the login the CMS already stores in this browser. Photos are shrunk to WebP
   (admin/compress.js), uploaded to assets/gallery/<album>/, then content/gallery.json is updated. */
(function () {
  var REPO = 'yeasirarafat-bd/doeh-website', BRANCH = 'staging/doeh-pages';
  var GALLERY_FILE = 'content/gallery.json';
  var $ = function (id) { return document.getElementById(id); };
  var state = { data: { items: [] }, sha: null, album: null, photos: [] };

  function token() { try { var u = JSON.parse(localStorage.getItem('netlify-cms-user') || 'null'); return u && u.token; } catch (e) { return null; } }
  function api(path, opts) {
    opts = opts || {};
    opts.headers = Object.assign({ Authorization: 'token ' + token(), Accept: 'application/vnd.github+json' }, opts.headers || {});
    return fetch('https://api.github.com/repos/' + REPO + path, opts).then(function (r) {
      if (!r.ok) throw new Error('GitHub replied ' + r.status);
      return r.status === 204 ? null : r.json();
    });
  }
  function slug(s) { return String(s || 'album').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'album'; }
  function b64FromBuffer(buf) {
    var bytes = new Uint8Array(buf), bin = '', chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(bin);
  }
  function putFile(path, base64, message, sha) {
    var body = { message: message, content: base64, branch: BRANCH };
    if (sha) body.sha = sha;
    return api('/contents/' + path, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }
  function getFile(path) {
    return api('/contents/' + path + '?ref=' + encodeURIComponent(BRANCH)).then(function (f) {
      var txt = decodeURIComponent(escape(atob(f.content.replace(/\n/g, ''))));
      return { sha: f.sha, json: JSON.parse(txt) };
    });
  }

  function setStatus(t) { $('upStatusLine').textContent = t; }

  function renderAlbums() {
    var sel = $('upAlbum'); sel.innerHTML = '';
    var o = document.createElement('option'); o.value = '__new'; o.textContent = 'New album'; sel.appendChild(o);
    (state.data.items || []).forEach(function (a, i) {
      var op = document.createElement('option'); op.value = String(i);
      op.textContent = (a.title || 'Untitled') + (a.date ? ' (' + a.date + ')' : '');
      sel.appendChild(op);
    });
    sel.value = '__new'; onAlbumChange();
  }
  function onAlbumChange() {
    var isNew = $('upAlbum').value === '__new';
    $('upNew').hidden = !isNew;
    if (!isNew) {
      var a = state.data.items[Number($('upAlbum').value)];
      state.photos = (a.photos || []).slice();
      $('upStatus').value = a.status || 'published';
    } else { state.photos = []; }
    drawList();
  }

  function drawList() {
    var box = $('upList'); box.innerHTML = '';
    state.photos.forEach(function (p, i) {
      var item = document.createElement('div'); item.className = 'up-item';
      var img = document.createElement('img'); img.src = p.image; img.alt = ''; img.loading = 'lazy';
      var right = document.createElement('div');
      var alt = document.createElement('input'); alt.type = 'text'; alt.value = p.alt || ''; alt.placeholder = 'Description for screen readers (required)';
      alt.setAttribute('aria-label', 'Description for photo ' + (i + 1));
      alt.addEventListener('input', function () { p.alt = alt.value; updateSave(); });
      var cap = document.createElement('input'); cap.type = 'text'; cap.value = p.caption || ''; cap.placeholder = 'Caption (optional)';
      cap.setAttribute('aria-label', 'Caption for photo ' + (i + 1));
      cap.addEventListener('input', function () { p.caption = cap.value; });
      var row = document.createElement('div'); row.className = 'row';
      [['gallery', 'Gallery page'], ['home', 'Home page']].forEach(function (pair) {
        var lab = document.createElement('label'); lab.style.margin = '0'; lab.style.fontWeight = '400';
        var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = (p.showOn || []).indexOf(pair[0]) !== -1;
        cb.addEventListener('change', function () {
          var on = (p.showOn || []).filter(function (x) { return x !== pair[0]; });
          if (cb.checked) on.push(pair[0]);
          p.showOn = on;
        });
        lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + pair[1])); row.appendChild(lab);
      });
      function btn(text, fn, disabled) { var b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.disabled = !!disabled; b.addEventListener('click', fn); return b; }
      row.appendChild(btn('Move up', function () { if (i > 0) { var t = state.photos[i]; state.photos[i] = state.photos[i - 1]; state.photos[i - 1] = t; drawList(); } }, i === 0));
      row.appendChild(btn('Move down', function () { if (i < state.photos.length - 1) { var t = state.photos[i]; state.photos[i] = state.photos[i + 1]; state.photos[i + 1] = t; drawList(); } }, i === state.photos.length - 1));
      row.appendChild(btn('Remove', function () { state.photos.splice(i, 1); drawList(); }));
      right.appendChild(alt); right.appendChild(cap); right.appendChild(row);
      item.appendChild(img); item.appendChild(right); box.appendChild(item);
    });
    updateSave();
  }
  function updateSave() {
    var ok = state.photos.length > 0 && state.photos.every(function (p) { return p.alt && p.alt.trim(); });
    $('upSave').disabled = !ok;
  }

  function onFiles(e) {
    var files = Array.prototype.slice.call(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    if (!token()) { setStatus('Please log in to /admin first, then come back.'); return; }
    var albumName = $('upAlbum').value === '__new' ? ($('upTitle').value || 'new-album') : state.data.items[Number($('upAlbum').value)].title;
    var folder = 'assets/gallery/' + slug(albumName);
    var stamp = Date.now().toString(36);
    var n = 0, problems = [];
    setStatus('Uploading ' + files.length + ' photo(s)...');
    files.reduce(function (p, f) {
      return p.then(function () {
        return window.DOEHCompress.compress(f, 'gallery').then(function (r) {
          return r.blob.arrayBuffer().then(function (buf) {
            var path = folder + '/' + slug(f.name) + '-' + stamp + '-' + (++n) + '.webp';
            return putFile(path, b64FromBuffer(buf), 'Media: upload ' + path).then(function () {
              state.photos.push({ image: '/' + path, alt: '', caption: '', showOn: ['gallery'] });
            });
          });
        }).catch(function (err) { problems.push(f.name + ': ' + (err.message || 'could not upload')); });
      });
    }, Promise.resolve()).then(function () {
      drawList();
      setStatus(problems.length ? problems.join(' ') : (files.length + ' photo(s) uploaded. Add a description to each, then save.'));
    });
  }

  function save() {
    var isNew = $('upAlbum').value === '__new';
    var album;
    if (isNew) {
      if (!$('upTitle').value.trim()) { setStatus('Please give the album a title.'); return; }
      album = { status: $('upStatus').value, category: $('upCat').value, title: $('upTitle').value.trim(),
        date: $('upDate').value, description: $('upDesc').value.trim(), cover: '', coverAlt: '', photos: state.photos };
    } else {
      album = state.data.items[Number($('upAlbum').value)];
      album.status = $('upStatus').value; album.photos = state.photos;
    }
    $('upSave').disabled = true; $('upDone').textContent = 'Saving...';
    getFile(GALLERY_FILE).then(function (cur) {
      var data = cur.json; data.items = data.items || [];
      if (isNew) data.items.push(album);
      else {
        var idx = Number($('upAlbum').value);
        data.items[idx] = album;
      }
      return putFile(GALLERY_FILE, btoa(unescape(encodeURIComponent(JSON.stringify(data, null, 2) + '\n'))),
        'Content: album photos / ' + album.title, cur.sha);
    }).then(function () {
      $('upDone').textContent = 'Saved. The album will show on the website after the staging site updates (about a minute).';
      return loadData();
    }).catch(function (err) {
      $('upDone').textContent = 'Could not save: ' + (err.message || 'unknown error') + '. Your photos are uploaded; try saving again.';
      updateSave();
    });
  }

  function getFile(path) { return getFileRaw(path); }
  function getFileRaw(path) {
    return api('/contents/' + path + '?ref=' + encodeURIComponent(BRANCH)).then(function (f) {
      var txt = decodeURIComponent(escape(atob(f.content.replace(/\n/g, ''))));
      return { sha: f.sha, json: JSON.parse(txt) };
    });
  }
  function loadData() {
    return getFileRaw(GALLERY_FILE).then(function (cur) { state.data = cur.json; state.sha = cur.sha; renderAlbums(); });
  }

  function init() {
    if (!token()) { $('upAuth').hidden = false; return; }
    loadData().catch(function (e) { setStatus('Could not load albums: ' + e.message); });
    $('upAlbum').addEventListener('change', onAlbumChange);
    $('upFiles').addEventListener('change', onFiles);
    $('upSave').addEventListener('click', save);
    $('upTitle').addEventListener('input', function () { /* title only used for the folder */ });
  }
  window.DOEHUpload = { slug: slug, b64FromBuffer: b64FromBuffer };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
