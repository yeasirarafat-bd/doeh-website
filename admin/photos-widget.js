/* DOEH multi-photo widget for the CMS (Gallery album photos).
   Select or drop many photos at once. Each one is shrunk in the browser (admin/compress.js),
   uploaded to the repo, and added to the list. Each photo then gets a description, caption and
   the places it should appear (Gallery page, Home page). Photos can be moved and removed.
   Exposes window.DOEHPhotos with the pure logic so it can be tested. */
(function () {
  var REPO = 'yeasirarafat-bd/doeh-website';
  var BRANCH = 'staging/doeh-pages';
  var FOLDER = 'assets/gallery/uploads';

  function slug(name) {
    return String(name || 'photo').replace(/\.[^.]+$/, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'photo';
  }
  function stamp() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function newPath(filename) { return FOLDER + '/' + slug(filename) + '-' + stamp() + '.webp'; }
  function newItem(src) {
    return { image: '/' + src, alt: '', caption: '', showOn: ['gallery'] };
  }
  function addItems(list, items) { return (list || []).concat(items); }
  function removeAt(list, i) { return list.filter(function (_, k) { return k !== i; }); }
  function moveAt(list, i, dir) {
    var j = i + dir; if (j < 0 || j >= list.length) return list.slice();
    var out = list.slice(); var t = out[i]; out[i] = out[j]; out[j] = t; return out;
  }
  function updateAt(list, i, field, value) {
    return list.map(function (it, k) {
      if (k !== i) return it;
      var c = Object.assign({}, it); c[field] = value; return c;
    });
  }
  function toBase64(blob) {
    return blob.arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf), bin = '', chunk = 0x8000;
      for (var i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      return btoa(bin);
    });
  }
  function token() {
    try { var u = JSON.parse(localStorage.getItem('netlify-cms-user') || 'null'); return u && u.token; }
    catch (e) { return null; }
  }
  // Uploads one compressed blob to the repo on the staging branch. Returns the repo path.
  function uploadBlob(blob, path, tok) {
    return toBase64(blob).then(function (content) {
      return fetch('https://api.github.com/repos/' + REPO + '/contents/' + path, {
        method: 'PUT',
        headers: { Authorization: 'token ' + tok, 'Content-Type': 'application/json', Accept: 'application/vnd.github+json' },
        body: JSON.stringify({ message: 'Media: upload ' + path, content: content, branch: BRANCH })
      }).then(function (r) {
        if (!r.ok) throw new Error('GitHub upload failed (' + r.status + ')');
        return path;
      });
    });
  }
  // Compress many files, upload each, return the list of new photo items.
  function processFiles(files, compressFn, uploadFn) {
    var out = [], problems = [];
    return files.reduce(function (p, f) {
      return p.then(function () {
        return compressFn(f).then(function (r) {
          return uploadFn(r.blob, newPath(f.name)).then(function (path) {
            out.push(newItem(path));
          });
        }).catch(function (e) { problems.push(f.name + ': ' + (e && e.message ? e.message : 'could not upload')); });
      });
    }, Promise.resolve()).then(function () { return { items: out, problems: problems }; });
  }

  window.DOEHPhotos = {
    slug: slug, newPath: newPath, newItem: newItem, addItems: addItems,
    removeAt: removeAt, moveAt: moveAt, updateAt: updateAt,
    uploadBlob: uploadBlob, processFiles: processFiles, token: token
  };

  // Register the Decap widget when the CMS and its helpers are available
  if (window.CMS && window.h && window.createClass && window.DOEHCompress) {
    var h = window.h, createClass = window.createClass;
    var Control = createClass({
      getInitialState: function () { return { busy: false, note: '' }; },
      list: function () {
        var v = this.props.value;
        if (!v) return [];
        return v.toJS ? v.toJS() : (Array.isArray(v) ? v : []);
      },
      emit: function (list) { this.props.onChange(list); },
      onFiles: function (e) {
        var self = this, files = Array.prototype.slice.call(e.target.files || []);
        e.target.value = '';
        if (!files.length) return;
        var tok = token();
        if (!tok) { this.setState({ note: 'Please log in to the admin again, then upload.' }); return; }
        this.setState({ busy: true, note: 'Uploading ' + files.length + ' photo(s)...' });
        processFiles(files, function (f) { return window.DOEHCompress.compress(f, 'gallery'); },
          function (blob, path) { return uploadBlob(blob, path, tok); })
          .then(function (res) {
            self.emit(addItems(self.list(), res.items));
            self.setState({ busy: false, note: res.problems.length ? res.problems.join(' ') : (res.items.length + ' photo(s) added.') });
          });
      },
      change: function (i, field, value) { this.emit(updateAt(this.list(), i, field, value)); },
      toggle: function (i, place) {
        var list = this.list();
        var on = (list[i].showOn || []).slice();
        var at = on.indexOf(place);
        if (at === -1) on.push(place); else on.splice(at, 1);
        this.change(i, 'showOn', on);
      },
      render: function () {
        var self = this, list = this.list();
        var kids = [
          h('label', { key: 'add', style: { display: 'block', fontWeight: 700, marginBottom: '.5rem' } },
            'Add photos (select or drop many at once)'),
          h('input', { key: 'file', type: 'file', accept: 'image/*', multiple: true, disabled: this.state.busy,
            onChange: function (e) { self.onFiles(e); }, 'aria-label': 'Add photos' }),
          this.state.note ? h('p', { key: 'note', role: 'status', style: { margin: '.6rem 0', color: '#0e4526' } }, this.state.note) : null
        ];
        list.forEach(function (it, i) {
          kids.push(h('div', { key: 'p' + i, style: { border: '1px solid #d7e6dc', borderRadius: '10px', padding: '.75rem', margin: '.75rem 0' } },
            h('p', { style: { margin: '0 0 .4rem', fontSize: '13px', color: '#3f5348' } }, it.image),
            h('label', { style: { display: 'block', fontWeight: 700 } }, 'Description (for screen readers)'),
            h('input', { type: 'text', value: it.alt || '', onChange: function (e) { self.change(i, 'alt', e.target.value); },
              style: { width: '100%', margin: '.2rem 0 .5rem', padding: '.5rem' } }),
            h('label', { style: { display: 'block', fontWeight: 700 } }, 'Caption (optional)'),
            h('input', { type: 'text', value: it.caption || '', onChange: function (e) { self.change(i, 'caption', e.target.value); },
              style: { width: '100%', margin: '.2rem 0 .5rem', padding: '.5rem' } }),
            h('div', null,
              h('label', { style: { marginRight: '1rem' } }, h('input', { type: 'checkbox', checked: (it.showOn || []).indexOf('gallery') !== -1, onChange: function () { self.toggle(i, 'gallery'); } }), ' Gallery page'),
              h('label', null, h('input', { type: 'checkbox', checked: (it.showOn || []).indexOf('home') !== -1, onChange: function () { self.toggle(i, 'home'); } }), ' Home page')
            ),
            h('div', { style: { marginTop: '.5rem', display: 'flex', gap: '.5rem' } },
              h('button', { type: 'button', onClick: function () { self.emit(moveAt(list, i, -1)); }, disabled: i === 0 }, 'Move up'),
              h('button', { type: 'button', onClick: function () { self.emit(moveAt(list, i, 1)); }, disabled: i === list.length - 1 }, 'Move down'),
              h('button', { type: 'button', onClick: function () { self.emit(removeAt(list, i)); } }, 'Remove')
            )
          ));
        });
        return h('div', null, kids);
      }
    });
    var Preview = createClass({
      render: function () {
        var v = this.props.value; var list = v && v.toJS ? v.toJS() : (Array.isArray(v) ? v : []);
        return h('p', null, list.length + ' photo(s)');
      }
    });
    window.CMS.registerWidget('doeh-photos', Control, Preview);
  }
})();
