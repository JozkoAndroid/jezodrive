// JezoDrive app start page. Checks that the site answers, then opens the drive.
// Without an answer it shows the offline screen and retries every 5 seconds
// and whenever the system reports that the network is back.
(function () {
  'use strict';
  var ORIGIN = 'https://jezodrive.duckdns.org';
  var HOME = ORIGIN + '/drive/';
  var TEXT = {
    en: { title: "You're offline", text: 'JezoDrive cannot be reached right now. Trying again automatically.', retry: 'Retry', busy: 'Connecting' },
    de: { title: 'Keine Verbindung', text: 'JezoDrive ist gerade nicht erreichbar. Neuer Versuch läuft automatisch.', retry: 'Erneut versuchen', busy: 'Verbinde' },
    sk: { title: 'Ste offline', text: 'JezoDrive je momentálne nedostupný. Skúšame to znova automaticky.', retry: 'Skúsiť znova', busy: 'Pripájam' }
  };
  function pickLanguage() {
    var langs = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || 'en'];
    for (var i = 0; i < langs.length; i++) {
      var code = String(langs[i] || '').toLowerCase().slice(0, 2);
      if (TEXT[code]) { return code; }
    }
    return 'en';
  }
  var lang = pickLanguage();
  var t = TEXT[lang];
  document.documentElement.lang = lang;
  document.getElementById('t-title').textContent = t.title;
  document.getElementById('t-text').textContent = t.text;
  var retry = document.getElementById('retry');
  retry.textContent = t.retry;

  var params = new URLSearchParams(location.search);
  var next = params.get('next') || '';
  if (next.indexOf(ORIGIN + '/') !== 0) { next = HOME; }
  var offline = document.getElementById('offline');
  var busy = document.getElementById('busy');
  var checking = false;
  var busyTimer = null;

  function reachable() {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) { ctl.abort(); } }, 8000);
    // no-cors: an opaque answer is enough to know that the server is up.
    return fetch(ORIGIN + '/api/config?app=' + Date.now(), {
      mode: 'no-cors', cache: 'no-store', credentials: 'omit', signal: ctl ? ctl.signal : undefined
    }).then(function () { return true; }, function () { return false; })
      .then(function (ok) { clearTimeout(timer); return ok; });
  }
  function setChecking(on) {
    checking = on;
    retry.disabled = on;
    retry.textContent = on ? t.busy : t.retry;
    clearTimeout(busyTimer);
    if (on && offline.hidden) {
      // Show the dots only when the first check is slow, so a fast start shows just the logo.
      busyTimer = setTimeout(function () { busy.hidden = false; }, 1200);
    } else {
      busy.hidden = true;
    }
  }
  function check() {
    if (checking) { return; }
    setChecking(true);
    reachable().then(function (ok) {
      if (ok) {
        // replace(): the start page must not stay in the history, or Back would loop.
        location.replace(next);
        return;
      }
      setChecking(false);
      offline.hidden = false;
    });
  }
  retry.addEventListener('click', check);
  window.addEventListener('online', check);
  setInterval(function () { if (!offline.hidden) { check(); } }, 5000);
  if (params.has('offline')) { offline.hidden = false; }
  check();
})();
