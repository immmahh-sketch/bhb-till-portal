/* Black Horse Beamish: job listings for the website Careers page.
   Loaded by the Careers page's header code injection (the address stays the same, so nothing on Squarespace needs touching).
   The jobs are NOT in this file: they come from the Staff Portal's "Recruitment" tile (recruitment-api, action "public"), so adding, editing,
   hiding or removing a job there changes this page within a minute or two. The old Head Chef advert and its video are no longer shown
   (the files head-chef.mp4 and poster.jpg are still in this folder, unused). */
(function () {
  var FEED = 'https://safcrtrfdzsnftghibot.supabase.co/functions/v1/recruitment-api?action=public';
  var PHONE = '01207 232569';
  var CSS = [
    '.bhb-hc{background:#F8F8F8;color:#3F2F28;padding:clamp(40px,6vw,84px) 20px;font-family:Raleway,"Helvetica Neue",Arial,sans-serif}',
    '.bhb-hc+.bhb-hc{border-top:1px solid #E7E7E7}',
    '.bhb-hc *{box-sizing:border-box}',
    '.bhb-hc .in{max-width:1080px;margin:0 auto}',
    '.bhb-hc .eyebrow{margin:0 0 10px!important;text-align:center;font:600 12px/1.4 Raleway,sans-serif!important;letter-spacing:.24em;text-transform:uppercase;color:#4D604F}',
    '.bhb-hc h2{margin:0 0 10px!important;text-align:center;color:#4D604F!important;text-transform:none!important;font:500 clamp(36px,5.4vw,64px)/1.08 "Orpheus Pro","Cormorant Garamond",Georgia,serif!important}',
    '.bhb-hc .posted{margin:0 0 16px!important;text-align:center;font:600 11px/1.4 Raleway,sans-serif!important;letter-spacing:.2em;text-transform:uppercase;color:#6b5a52}',
    '.bhb-hc .posted b{display:inline-block;background:#4D604F;color:#fff;font-weight:600;padding:3px 9px;margin-right:8px;letter-spacing:.16em}',
    '.bhb-hc .pay{margin:0 0 8px!important;text-align:center;font:600 clamp(15px,2vw,18px)/1.5 Raleway,sans-serif!important;letter-spacing:.04em;color:#3F2F28}',
    '.bhb-hc .cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:clamp(22px,3vw,44px);margin:clamp(26px,4vw,46px) 0 30px}',
    '.bhb-hc h3{margin:0 0 12px!important;color:#4D604F!important;text-transform:none!important;font:500 28px/1.15 "Orpheus Pro","Cormorant Garamond",Georgia,serif!important}',
    '.bhb-hc p,.bhb-hc li{font:400 16px/1.65 Raleway,sans-serif!important;color:#3F2F28!important}',
    '.bhb-hc p{margin:0 0 12px!important}',
    '.bhb-hc ul{margin:0!important;padding:0 0 0 18px!important}',
    '.bhb-hc li{margin:0 0 6px!important}',
    '.bhb-hc .act{text-align:center;margin-top:22px}',
    '.bhb-hc .btn{display:inline-block;padding:18px 40px;background:#4D604F;color:#fff!important;text-decoration:none!important;font:600 13px/1 Raleway,sans-serif;letter-spacing:.2em;text-transform:uppercase;transition:background .2s}',
    '.bhb-hc .btn:hover{background:#3F2F28}',
    '.bhb-hc .note{margin:18px 0 0!important;text-align:center;font-size:14px!important}',
    '.bhb-hc.none h2{font-size:clamp(28px,4vw,42px)!important}'
  ].join('');

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function longDate(ymd) {
    var d = new Date(String(ymd) + 'T12:00:00Z');
    return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  }
  function paras(t) { return String(t || '').split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(Boolean).map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join(''); }
  function list(a) { return (a && a.length) ? '<ul>' + a.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : ''; }

  function card(j, first) {
    var line = [j.pay, j.hours].filter(Boolean).map(esc).join(' &middot; ');
    var cols = '';
    if (j.summary) cols += '<div><h3>The role</h3>' + paras(j.summary) + '</div>';
    if (j.duties && j.duties.length) cols += '<div><h3>What you will do</h3>' + list(j.duties) + '</div>';
    if (j.about_you && j.about_you.length) cols += '<div><h3>About you</h3>' + list(j.about_you) + '</div>';
    if (j.benefits && j.benefits.length) cols += '<div><h3>What you get</h3>' + list(j.benefits) + '</div>';
    return '<div class="in">' +
      '<p class="eyebrow">' + (first ? 'An opportunity not to be missed' : 'Also now open') + '</p>' +
      '<h2>' + esc(j.title) + '</h2>' +
      '<p class="posted"><b>Now open</b>Posted ' + esc(longDate(j.posted_on)) + '</p>' +
      (line ? '<p class="pay">' + line + '</p>' : '') +
      (j.location ? '<p class="pay" style="font-weight:500!important">' + esc(j.location) + '</p>' : '') +
      (cols ? '<div class="cols">' + cols + '</div>' : '') +
      (j.indeed_url ? '<div class="act"><a class="btn" href="' + esc(j.indeed_url) + '" target="_blank" rel="noopener">Apply on Indeed</a></div>' : '') +
      '<p class="note">Prefer a chat first? Call us on ' + PHONE + '.</p></div>';
  }

  /* Google for Jobs: a JobPosting for each live job (only facts we hold; no pay figures are guessed) */
  function jsonLd(jobs) {
    return jobs.map(function (j) {
      var d = [j.summary].concat(j.duties || [], j.about_you || [], j.benefits || []).filter(Boolean).join('\n');
      return {
        '@context': 'https://schema.org', '@type': 'JobPosting', title: j.title, datePosted: j.posted_on,
        description: d || j.title, hiringOrganization: { '@type': 'Organization', name: 'Black Horse Beamish', sameAs: 'https://www.blackhorsebeamish.co.uk' },
        jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: 'Beamish', addressRegion: 'County Durham', addressCountry: 'GB' } },
        directApply: false, url: j.indeed_url || undefined
      };
    });
  }

  function mount(jobs) {
    if (document.querySelector('.bhb-hc')) return;
    var after = document.querySelector('section[data-section-id="67757e8e5a81aa19b4f9bf4d"]');
    var before = document.querySelector('section[data-section-id="6735ce43d1fc2530b98f3e79"]');
    var host = after ? after.parentNode : (before ? before.parentNode : (document.querySelector('main article') || document.querySelector('main')));
    if (!host) return;
    var css = document.createElement('style'); css.textContent = CSS; document.head.appendChild(css);
    var frag = document.createDocumentFragment();
    if (jobs.length) {
      jobs.forEach(function (j, i) { var s = document.createElement('section'); s.className = 'bhb-hc'; s.id = 'job-' + j.id; s.innerHTML = card(j, i === 0); frag.appendChild(s); });
      var ld = document.createElement('script'); ld.type = 'application/ld+json'; ld.textContent = JSON.stringify(jsonLd(jobs)); frag.appendChild(ld);
    } else {
      var n = document.createElement('section'); n.className = 'bhb-hc none';
      n.innerHTML = '<div class="in"><h2>No vacancies at the moment</h2><p class="note">Please check back soon, or call us on ' + PHONE + ' to ask about future roles.</p></div>';
      frag.appendChild(n);
    }
    if (after) host.insertBefore(frag, after.nextSibling); else if (before) host.insertBefore(frag, before); else host.appendChild(frag);
  }

  function go() {
    if (!window.fetch) return;
    fetch(FEED, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (d) { mount(Array.isArray(d && d.jobs) ? d.jobs : []); })
      .catch(function () { /* the feed could not be reached: leave the page as it is rather than show a wrong message */ });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
