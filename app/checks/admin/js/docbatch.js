/* DocBatch: scan a multi-page document in one go.
   1. Take all the photos first: each one is straightened and cleaned up straight away, the page edges are found automatically, nothing is asked.
   2. Press Done to see the whole document as one: every page can have its edges adjusted, be retaken, moved or removed.
   3. Use this document hands the pages back (the caller joins them into one PDF).
   Needs docscan.js (DocScan.auto / DocScan.scan). Modern browsers only, like the scanner itself.
   DocBatch.open(pages, { start: "capture" | "review" }) resolves to the new list of pages, or null if cancelled.
   A page is { file, scanned, orig, pts, rot, found }: file = what gets saved, orig = the photo it came from (null for an uploaded photo). */
(function (global) {
  'use strict';

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function btn(label, fn, cls) { var b = el('button', cls || '', label); b.type = 'button'; b.addEventListener('click', fn); return b; }

  function open(initial, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      DocScan.injectCss();
      var init = initial || [];
      var pages = init.map(function (p) { return Object.assign({}, p); });
      var mode = (opts.start === 'review' && pages.length) ? 'review' : 'capture';
      var urls = [], pending = 0, errors = [];
      var ov = el('div', 'ds-ov'); ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Scan pages');
      var top = el('div', 'ds-top'), title = el('b'), hint = el('span');
      top.append(title, hint);
      var stage = el('div', 'ds-stage'), bar = el('div', 'ds-bar');
      ov.append(top, stage, bar);
      document.body.appendChild(ov);
      var prevOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = 'hidden';

      var camIn = el('input'); camIn.type = 'file'; camIn.accept = 'image/*'; camIn.setAttribute('capture', 'environment'); camIn.hidden = true;
      var libIn = el('input'); libIn.type = 'file'; libIn.accept = 'image/*'; libIn.multiple = true; libIn.hidden = true;
      var retakeIn = el('input'); retakeIn.type = 'file'; retakeIn.accept = 'image/*'; retakeIn.setAttribute('capture', 'environment'); retakeIn.hidden = true;
      ov.append(camIn, libIn, retakeIn);

      function finish(v) {
        document.removeEventListener('keydown', onKey, true);
        urls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} });
        document.documentElement.style.overflow = prevOverflow;
        ov.remove();
        resolve(v);
      }
      function onKey(e) { if (e.key === 'Escape' && !document.querySelector('.ds-ov ~ .ds-ov')) { e.stopPropagation(); cancel(); } }
      document.addEventListener('keydown', onKey, true);
      function cancel() {
        var added = pages.length !== init.length || pages.some(function (p, i) { return !init[i] || init[i].file !== p.file; });
        if (added && !confirm('Throw away these pages?')) return;
        finish(null);
      }
      function url(f) { var u = URL.createObjectURL(f); urls.push(u); return u; }
      function cleanUrls() { urls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} }); urls = []; }

      // ---- adding photos: each is straightened as it arrives, one at a time
      var queue = Promise.resolve();
      function addPhotos(files, replaceIndex) {
        Array.prototype.forEach.call(files, function (f) {
          pending++;
          if (mode === 'capture') draw();
          queue = queue.then(function () {
            return DocScan.auto(f, { name: 'page' }).then(function (r) {
              var page = { file: r.file, scanned: true, orig: f, pts: r.pts, rot: r.rot, found: r.found };
              if (replaceIndex != null && pages[replaceIndex]) pages[replaceIndex] = page; else pages.push(page);
            }).catch(function (err) {
              errors.push((f.name || 'A photo') + ': ' + ((err && err.message) || 'could not be read'));
            });
          }).then(function () { pending--; draw(); });
        });
      }
      camIn.addEventListener('change', function () { var f = camIn.files; if (f && f.length) addPhotos(f); camIn.value = ''; });
      libIn.addEventListener('change', function () { var f = libIn.files; if (f && f.length) addPhotos(f); libIn.value = ''; });
      var retakeIndex = null;
      retakeIn.addEventListener('change', function () { var f = retakeIn.files; if (f && f.length && retakeIndex != null) addPhotos([f[0]], retakeIndex); retakeIn.value = ''; retakeIndex = null; });

      // ---- screens
      function draw() { cleanUrls(); if (mode === 'review') drawReview(); else drawCapture(); }

      function drawCapture() {
        title.textContent = pages.length ? pages.length + (pages.length === 1 ? ' page' : ' pages') + ' scanned' : 'Scan the pages';
        hint.textContent = 'Take a photo of each page. The edges are found for you; you can check every page together when you press Done.';
        var wrap = el('div'); wrap.style.cssText = 'width:100%;height:100%;overflow:auto;padding:8px 6px;display:flex;flex-wrap:wrap;gap:10px;align-content:flex-start;justify-content:center';
        pages.forEach(function (pg, i) {
          var c = el('div'); c.style.cssText = 'width:110px;text-align:center;font-size:12px;color:#cfc7bd';
          var im = el('img'); im.src = url(pg.file); im.alt = 'Page ' + (i + 1); im.style.cssText = 'width:110px;height:140px;object-fit:contain;background:#fff;border-radius:4px;display:block';
          c.append(im, document.createTextNode('Page ' + (i + 1) + (pg.found === false ? ' (check edges)' : '')));
          wrap.append(c);
        });
        for (var k = 0; k < pending; k++) { var ph = el('div', '', 'Straightening…'); ph.style.cssText = 'width:110px;height:140px;border:1px dashed #5a5148;border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:12px;color:#cfc7bd;text-align:center'; wrap.append(ph); }
        if (!pages.length && !pending) { var m = el('div', 'ds-msg', 'Press Take a photo, hold the camera over the page, and take it. Then take the next page.'); wrap.append(m); }
        if (errors.length) { var er = el('div', 'ds-msg', errors.join(' ')); er.style.cssText = 'width:100%;color:#ffb4a4'; wrap.append(er); }
        stage.replaceChildren(wrap);
        var done = btn(pages.length ? 'Done (' + pages.length + ')' : 'Done', function () {
          if (pending) { hint.textContent = 'One moment, still straightening the last photo.'; return; }
          if (!pages.length) { hint.textContent = 'Take at least one photo first.'; return; }
          mode = 'review'; draw();
        }, 'ds-go');
        bar.replaceChildren(btn('Cancel', cancel), btn('Choose photos', function () { libIn.click(); }), btn('Take a photo', function () { camIn.click(); }, pages.length ? '' : 'ds-go'), done);
      }

      function drawReview() {
        var bad = pages.filter(function (p) { return p.found === false; }).length;
        title.textContent = 'Check your document (' + pages.length + (pages.length === 1 ? ' page' : ' pages') + ')';
        hint.textContent = bad ? bad + (bad === 1 ? ' page' : ' pages') + " didn't have clear edges: tap Adjust edges on " + (bad === 1 ? 'it' : 'them') + '.' : 'Scroll through the pages. Tap Adjust edges or Retake on any page that is not right.';
        var wrap = el('div'); wrap.style.cssText = 'width:100%;height:100%;overflow:auto;padding:8px 10px;display:flex;flex-direction:column;align-items:center;gap:18px';
        pages.forEach(function (pg, i) {
          var c = el('div'); c.style.cssText = 'width:100%;max-width:560px;text-align:center';
          var im = el('img', 'ds-prev'); im.src = url(pg.file); im.alt = 'Page ' + (i + 1); im.style.cssText = 'width:100%;height:auto;max-height:none;background:#fff;box-shadow:0 2px 18px rgba(0,0,0,.6)';
          var lab = el('div', '', 'Page ' + (i + 1) + ' of ' + pages.length + (pg.found === false ? '  -  check the edges' : '')); lab.style.cssText = 'margin:8px 0 6px;font-size:13px;color:' + (pg.found === false ? '#ffd37a' : '#cfc7bd');
          var row = el('div'); row.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;justify-content:center';
          function small(label, fn, off) { var b = btn(label, fn); b.style.cssText = 'font:inherit;font-weight:600;border:1px solid #5a5148;background:#2b241d;color:#fff;border-radius:8px;padding:8px 12px;min-height:40px;cursor:pointer' + (off ? ';opacity:.4' : ''); b.disabled = !!off; return b; }
          row.append(
            small('Adjust edges', function () { adjust(i); }, !pg.orig),
            small('Retake', function () { retakeIndex = i; retakeIn.click(); }),
            small('Move earlier', function () { swap(i, i - 1); }, i === 0),
            small('Move later', function () { swap(i, i + 1); }, i === pages.length - 1),
            small('Remove', function () { if (confirm('Remove page ' + (i + 1) + '?')) { pages.splice(i, 1); if (!pages.length) mode = 'capture'; draw(); } })
          );
          c.append(im, lab, row);
          wrap.append(c);
        });
        if (pending) { var pm = el('div', 'ds-msg', 'Straightening the new photo…'); wrap.append(pm); }
        stage.replaceChildren(wrap);
        bar.replaceChildren(
          btn('Cancel', cancel),
          btn('Add more pages', function () { mode = 'capture'; draw(); }),
          btn('Use this document', function () {
            if (pending) { hint.textContent = 'One moment, still straightening the new photo.'; return; }
            finish(pages);
          }, 'ds-go')
        );
      }

      function swap(i, j) { if (j < 0 || j >= pages.length) return; var t = pages[i]; pages[i] = pages[j]; pages[j] = t; draw(); }
      // Adjust edges: the scanner opens on this page's own photo with its corners where they were; Scan, then Use this scan, replaces the page
      function adjust(i) {
        var pg = pages[i], got = null;
        DocScan.scan(pg.orig, { name: 'page', corners: pg.pts, rot: pg.rot || 0, onResult: function (r) { got = r; } }).then(function (f) {
          if (!f) return;                               // cancelled: nothing changes
          if (f === pg.orig) pages[i] = Object.assign({}, pg, { file: pg.orig, found: true });       // "Use original photo"
          else pages[i] = Object.assign({}, pg, { file: f, pts: got ? got.pts : pg.pts, rot: got ? got.rot : pg.rot, found: true });
          draw();
        });
      }

      draw();
    });
  }

  global.DocBatch = { open: open };
})(window);
