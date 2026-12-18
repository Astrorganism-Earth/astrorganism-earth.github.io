/* First-party, privacy-first reading & interaction telemetry for iami.earth & astrorganism.earth.
 * Zero cookies, zero localStorage, zero IP stored, zero keystroke/mouse-coordinate replay.
 * Honours Global Privacy Control & Do Not Track by exiting immediately and sending nothing.
 * Sends one compact aggregate summary (<= 980 B) strictly on tab hide / pagehide to same-origin /api/beacon. */
(function(){
  try {
    if (window.__iamiPulseLoaded) return;
    window.__iamiPulseLoaded = 1;
    if (navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
    if (!window.crypto || !crypto.getRandomValues) return;

    var host = (location.hostname || '').toLowerCase();
    var site = host.indexOf('astrorganism') !== -1 ? 'astrorganism.earth' : 'iami.earth';
    var r = new Uint8Array(8); crypto.getRandomValues(r);
    var pid = ''; for (var i = 0; i < 8; i++) pid += (r[i] < 16 ? '0' : '') + r[i].toString(16);

    function cleanKey(s) {
      return String(s || '').toLowerCase().replace(/[^a-z0-9\-/.:_>#]/g, '').slice(0, 40);
    }

    // Referrer classification (domain only, never full personal URLs or query strings)
    var ref = 'direct', rh = '';
    var ua = (navigator.userAgent || '').toLowerCase();
    try {
      var dr = document.referrer || '';
      if (dr) {
        var u = new URL(dr);
        var h = u.hostname.toLowerCase().replace(/^www\./, '');
        if (h === host || h.endsWith('.iami.earth') || h === 'iami.earth' || h === 'astrorganism.earth') {
          ref = 'internal';
        } else if (/google\.|bing\.|duckduckgo\.|baidu\.|yandex\.|perplexity\.|ecosia\.|kagi\.|sogou\.|so\.com|qwant\.|search\./.test(h)) {
          ref = 'search'; rh = h;
        } else if (/linkedin\.|lnkd\.in|t\.co|twitter\.|x\.com|bsky\.app|mastodon\.|reddit\.|news\.ycombinator\.|facebook\.|instagram\.|threads\.|tiktok\.|youtube\.|youtu\.be|zhihu\.|xiaohongshu\.|weibo\.|douban\.|substack\.|medium\.|wechat|weixin|qq\.com|telegram|t\.me|whatsapp/.test(h)) {
          ref = 'social'; rh = h === 'lnkd.in' ? 'linkedin.com' : (h === 't.co' ? 'x.com' : h);
        } else if (/mail\.google\.|outlook\.|mail\.proton\.|mail\.qq\.|mail\.163\.|fastmail\.|hey\.com/.test(h)) {
          ref = 'mail'; rh = h.indexOf('google') !== -1 ? 'gmail' : h;
        } else if (/zenodo\.org|arxiv\.org|aaai\.org|acm\.org|scholar\.google\.|researchgate\.|semanticscholar\.|orcid\.org|ronininstitute\.|lesswrong\.|alignmentforum\.|ea\.forum|forum\.effectivealtruism/.test(h)) {
          ref = 'academic'; rh = h;
        } else {
          ref = 'other'; rh = h;
        }
      } else if (/micromessenger/.test(ua)) {
        ref = 'social'; rh = 'wechat';
      } else if (/linkedinapp/.test(ua)) {
        ref = 'social'; rh = 'linkedin.com';
      }
    } catch (e) {}

    // Optional explicit campaign tag (?utm_source= or ?ref=)
    var utm = '';
    try {
      var qp = new URLSearchParams(location.search);
      var rawUtm = qp.get('utm_source') || qp.get('utm_campaign') || qp.get('ref') || '';
      if (rawUtm) {
        utm = rawUtm.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 28);
        if (ref === 'direct') {
          if (/mail|email|newsletter/.test(utm)) ref = 'mail';
          else if (/linkedin|twitter|x|bsky|wechat|social|tg|telegram|whatsapp/.test(utm)) ref = 'social';
        }
      }
    } catch (e) {}

    // Coarse IANA timezone (zero IP required)
    var tz = '';
    try {
      var z = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      if (/^[A-Za-z_]{2,16}\/[A-Za-z0-9_+-]{2,24}(?:\/[A-Za-z0-9_+-]{2,20})?$/.test(z)) tz = z;
    } catch (e) {}

    // Discover sections automatically across any iami.earth or astrorganism.earth page
    var secEls = [];
    var seenNames = {};
    function addSec(name, el) {
      if (!el || !name) return;
      var k = cleanKey(name);
      if (!k || seenNames[k]) return;
      seenNames[k] = 1;
      secEls.push([k, el]);
    }
    var heroEl = document.querySelector('header.hero, header, .hero');
    if (heroEl) addSec('hero', heroEl);
    var cand = document.querySelectorAll('#plain, #synergy, #materials, section[id], main > article[id], main > div[id], .papers-band, footer');
    for (var ci = 0; ci < cand.length && secEls.length < 22; ci++) {
      var el = cand[ci];
      if (el.offsetParent === null) continue;
      var nm = el.id || (el.classList.contains('papers-band') ? 'papers' : (el.tagName === 'FOOTER' ? 'footer' : ''));
      if (nm) addSec(nm.replace(/-(en|zh)$/, ''), el);
    }

    // Track active visible time, section dwell time, engaged reading time, pauses & re-reads
    var secs = {}, onScreen = {}, pauses = {}, clicks = {};
    var dur = 0, eng = 0, depth = 0, seq = 0, rr = 0;
    var lastTick = Date.now(), lastInteract = Date.now(), lastScrollAt = Date.now();
    var maxScrollY = 0, downPeakY = 0, lastScrollY = window.scrollY || 0;
    var pauseAccumMs = 0, pauseCredited = false, pauseSection = 'hero', videoPlaying = false;

    function scrollPct() {
      var h = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      return Math.min(100, Math.max(0, Math.round(((window.scrollY || 0) / h) * 100)));
    }
    function currentCenterSection() {
      var mid = window.innerHeight * 0.45;
      var best = null, bestDist = 1e9;
      for (var i = 0; i < secEls.length; i++) {
        var rct = secEls[i][1].getBoundingClientRect();
        if (rct.height < 20) continue;
        if (rct.top <= mid && rct.bottom >= mid) return secEls[i][0];
        var d = Math.min(Math.abs(rct.top - mid), Math.abs(rct.bottom - mid));
        if (d < bestDist) { bestDist = d; best = secEls[i][0]; }
      }
      return best || ('band' + (Math.floor(scrollPct() / 10) * 10));
    }

    if (window.IntersectionObserver) {
      var io = new IntersectionObserver(function(entries) {
        var now = Date.now();
        for (var i = 0; i < entries.length; i++) {
          var e = entries[i];
          var k = e.target.getAttribute('data-pulse-sec');
          if (!k) continue;
          if (e.isIntersecting) {
            if (!onScreen[k]) onScreen[k] = now;
          } else if (onScreen[k]) {
            secs[k] = (secs[k] || 0) + (now - onScreen[k]);
            delete onScreen[k];
          }
        }
      }, { threshold: 0.15 });
      for (var si = 0; si < secEls.length; si++) {
        secEls[si][1].setAttribute('data-pulse-sec', secEls[si][0]);
        io.observe(secEls[si][1]);
      }
    }

    function markInteract() { lastInteract = Date.now(); }
    addEventListener('pointerdown', markInteract, { passive: true });
    addEventListener('keydown', markInteract, { passive: true });
    addEventListener('touchstart', markInteract, { passive: true });

    // Scroll depth, pause detection & scroll-up re-read detection
    addEventListener('scroll', function() {
      var now = Date.now();
      lastInteract = now;
      lastScrollAt = now;
      pauseAccumMs = 0;
      pauseCredited = false;
      var y = window.scrollY || 0;
      var p = scrollPct();
      if (p > depth) depth = p;
      if (y > downPeakY) downPeakY = y;
      // Detect intentional scroll-up re-read (>= 280 px back up from peak)
      if (downPeakY - y >= 280 && y < lastScrollY) {
        rr = Math.min(99, rr + 1);
        downPeakY = y;
      }
      if (y > maxScrollY) maxScrollY = y;
      lastScrollY = y;
    }, { passive: true });

    // 1-second lightweight heartbeat to accrue active reading & pause hotspots
    setInterval(function() {
      var now = Date.now();
      var dt = now - lastTick;
      lastTick = now;
      if (document.visibilityState !== 'visible' || dt <= 0 || dt > 15000) return;
      dur += dt;
      var active = videoPlaying || (now - lastInteract < 30000);
      if (active) {
        eng += dt;
        // If visitor stopped scrolling for >= 2.5s while actively reading, log pause hotspot
        if (now - lastScrollAt >= 2500 && now - lastScrollAt < 65000) {
          var cur = currentCenterSection();
          if (cur !== pauseSection) { pauseSection = cur; pauseAccumMs = 0; pauseCredited = false; }
          if (!pauseCredited) {
            pauseCredited = true;
            pauses[cur] = (pauses[cur] || 0) + 3;
          } else {
            pauseAccumMs += dt;
            if (pauseAccumMs >= 950) {
              var addS = Math.max(1, Math.round(pauseAccumMs / 1000));
              pauseAccumMs = 0;
              pauses[cur] = (pauses[cur] || 0) + addS;
            }
          }
        }
      }
    }, 1000);

    // Track clicks on links, buttons, PDFs, poster zoom, globe toggles, language switches
    function sectionOf(el) {
      var n = el;
      while (n && n !== document.body) {
        var k = n.getAttribute && n.getAttribute('data-pulse-sec');
        if (k) return k;
        n = n.parentElement;
      }
      return currentCenterSection();
    }
    function logClick(sec, tag) {
      var key = cleanKey(sec + '>' + tag);
      if (!key) return;
      clicks[key] = (clicks[key] || 0) + 1;
    }

    document.addEventListener('click', function(ev) {
      lastInteract = Date.now();
      var t = ev.target && ev.target.closest ? ev.target.closest('a,button') : null;
      if (!t) return;
      var sec = sectionOf(t);
      var id = (t.id || '').toLowerCase();
      if (id === 'tg1') return logClick(sec, 'btn:globe-expanded');
      if (id === 'tg0') return logClick(sec, 'btn:globe-separate');
      if (id === 'openposterlb' || id === 'openposterbtn') return logClick(sec, 'poster:zoom');
      if (id === 'vfen') return logClick(sec, 'vid:lang-en');
      if (id === 'vfzh') return logClick(sec, 'vid:lang-zh');
      if (id === 'btnlangzh') return logClick(sec, 'btn:lang-zh');
      if (id === 'btnlangen') return logClick(sec, 'btn:lang-en');

      if (t.tagName === 'A') {
        var href = t.getAttribute('href') || '';
        if (!href || href === '#') return;
        if (href.charAt(0) === '#') return logClick(sec, 'jump:' + href.slice(1).slice(0, 20));
        try {
          var u = new URL(href, location.href);
          if (/\.pdf$/i.test(u.pathname)) {
            var fn = u.pathname.split('/').pop().replace(/\.pdf$/i, '').slice(0, 22);
            return logClick(sec, (fn.indexOf('poster') !== -1 ? 'poster:pdf' : 'pdf:' + fn));
          }
          if (u.hostname.toLowerCase() !== host) {
            return logClick(sec, 'out:' + u.hostname.toLowerCase().replace(/^www\./, ''));
          }
          return logClick(sec, 'link:' + u.pathname.replace(/\/+$/, '').slice(0, 28));
        } catch (e) {}
      } else if (t.tagName === 'BUTTON') {
        var lbl = (t.getAttribute('data-track') || id || (t.textContent || '').trim().slice(0, 18)).toLowerCase();
        if (lbl) logClick(sec, 'btn:' + lbl);
      }
    }, true);

    // Track <video> playback & quartile watch progress (25%, 50%, 75%, 100%)
    function wireVideos() {
      var vids = document.querySelectorAll('video');
      for (var i = 0; i < vids.length; i++) {
        (function(v) {
          var hit = {};
          var sec = sectionOf(v);
          v.addEventListener('play', function() {
            videoPlaying = true; lastInteract = Date.now();
            if (!hit.play) { hit.play = 1; logClick(sec, 'vid:play'); }
          });
          v.addEventListener('pause', function() { videoPlaying = false; });
          v.addEventListener('ended', function() {
            videoPlaying = false;
            if (!hit[100]) { hit[100] = 1; logClick(sec, 'vid:100'); }
          });
          v.addEventListener('timeupdate', function() {
            if (!v.duration || v.duration < 5) return;
            var pct = Math.round((v.currentTime / v.duration) * 100);
            [25, 50, 75].forEach(function(q) {
              if (pct >= q && !hit[q]) { hit[q] = 1; logClick(sec, 'vid:' + q); }
            });
          });
        })(vids[i]);
      }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireVideos);
    else wireVideos();

    function flushSections() {
      var now = Date.now();
      for (var k in onScreen) {
        secs[k] = (secs[k] || 0) + (now - onScreen[k]);
        onScreen[k] = now;
      }
    }

    function topMap(obj, limit) {
      var keys = Object.keys(obj).filter(function(k) { return obj[k] > 0; });
      keys.sort(function(a, b) { return obj[b] - obj[a]; });
      var out = {};
      for (var i = 0; i < Math.min(keys.length, limit); i++) out[keys[i]] = Math.round(obj[keys[i]]);
      return out;
    }

    function send() {
      flushSections();
      var now = Date.now();
      if (document.visibilityState === 'visible') {
        var dt = now - lastTick;
        if (dt > 0 && dt < 15000) { dur += dt; if (videoPlaying || now - lastInteract < 30000) eng += dt; }
        lastTick = now;
      }
      if (dur < 500 && !Object.keys(clicks).length) return;
      seq++;
      var pace = dur < 5000 ? 'bounce' : (eng >= 45000 && depth >= 50) ? 'deep' : (eng >= 15000 || depth >= 30 || Object.keys(pauses).length >= 2) ? 'read' : 'skim';
      var lang = (document.documentElement.getAttribute('data-lang') || document.documentElement.lang || navigator.language || '').slice(0, 2).toLowerCase();
      var payload = {
        pid: pid, seq: seq, s: site,
        p: (location.pathname || '/').replace(/\.html$/i, ''),
        w: window.innerWidth || 0,
        touch: ('ontouchstart' in window || navigator.maxTouchPoints > 0) ? 1 : 0,
        ref: ref, lang: /^[a-z]{2}$/.test(lang) ? lang : '',
        dur: Math.round(dur), eng: Math.round(eng), depth: depth, pace: pace,
        secs: topMap(secs, 14), clicks: topMap(clicks, 14),
        tilted: window.__tilted ? 1 : 0
      };
      if (rh) payload.rh = rh;
      if (utm) payload.utm = utm;
      if (tz) payload.tz = tz;
      if (rr > 0) payload.rr = rr;
      var pm = topMap(pauses, 8);
      if (Object.keys(pm).length) payload.pauses = pm;

      // Guarantee compact payload strictly under server's 1024-byte cap
      var body = JSON.stringify(payload);
      if (body.length > 940) { payload.secs = topMap(secs, 8); payload.clicks = topMap(clicks, 8); payload.pauses = topMap(pauses, 5); body = JSON.stringify(payload); }
      if (body.length > 940) { delete payload.pauses; payload.secs = topMap(secs, 6); payload.clicks = topMap(clicks, 6); body = JSON.stringify(payload); }

      try {
        if (navigator.sendBeacon) navigator.sendBeacon('/api/beacon', body);
        else fetch('/api/beacon', { method: 'POST', body: body, keepalive: true }).catch(function(){});
      } catch (e) {}
    }

    document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'hidden') send(); });
    addEventListener('pagehide', send);
  } catch (e) {}
})();
