/* Connects admin/compress.js to every photo picker in the CMS.
   When an editor chooses images, each one is shrunk in the browser first,
   then handed to the CMS as if the editor had picked the smaller file.
   The size rule follows the collection the editor is working in. */
(function () {
  var COLLECTION_RULE = {
    news: 'news', events: 'event', partners: 'partner', gallery: 'gallery',
    faculty: 'faculty', leadership: 'leadership', heroes: 'hero'
  };
  var passing = false; // true while we hand compressed files back to the CMS

  function ruleFromHash() {
    var m = /collections\/([a-z-]+)/.exec(location.hash || '');
    return (m && COLLECTION_RULE[m[1]]) || 'news';
  }

  function notify(message) {
    var box = document.getElementById('doeh-upload-note');
    if (!box) {
      box = document.createElement('div');
      box.id = 'doeh-upload-note';
      box.setAttribute('role', 'status');
      box.setAttribute('aria-live', 'polite');
      box.style.cssText = 'position:fixed;left:1rem;bottom:1rem;max-width:26rem;z-index:99999;' +
        'background:#0e4526;color:#fff;padding:.8rem 1rem;border-radius:10px;font:500 .95rem/1.4 Outfit,system-ui,sans-serif;' +
        'box-shadow:0 8px 22px rgba(0,0,0,.2)';
      document.body.appendChild(box);
    }
    box.textContent = message;
    clearTimeout(box._t);
    box._t = setTimeout(function () { box.remove(); }, 9000);
  }

  function handleChange(e) {
    if (passing) return; // our own hand-back: let the CMS receive it
    var input = e.target;
    if (!input || input.tagName !== 'INPUT' || input.type !== 'file' || !input.files || !input.files.length) return;
    if (!window.DOEHCompress) return;

    var originals = Array.prototype.slice.call(input.files);
    var rule = ruleFromHash();

    // Stop the original event so the CMS does not upload the large files.
    e.stopImmediatePropagation();

    Promise.all(originals.map(function (f) {
      return DOEHCompress.compress(f, rule).then(function (r) {
        return { file: r.blob instanceof File ? r.blob : new File([r.blob], r.name, { type: r.blob.type }),
                 result: r, original: f };
      }, function (err) {
        return { error: err, original: f };
      });
    })).then(function (items) {
      var dt = new DataTransfer();
      var problems = [];
      items.forEach(function (it) {
        if (it.error) { problems.push(it.original.name + ': ' + it.error.message); dt.items.add(it.original); return; }
        dt.items.add(it.file);
        if (it.result.overLimit) problems.push(it.file.name + ' is still large after shrinking. Please choose a smaller photo.');
      });
      input.files = dt.files;
      passing = true;
      try { input.dispatchEvent(new Event('change', { bubbles: true })); }
      finally { passing = false; }
      if (problems.length) notify(problems.join(' '));
    });
  }

  document.addEventListener('change', handleChange, true);
  window.DOEHUploadHook = { ruleFromHash: ruleFromHash, COLLECTION_RULE: COLLECTION_RULE };
})();
