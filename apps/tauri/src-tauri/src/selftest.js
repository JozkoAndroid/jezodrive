// Debug builds only, with JEZODRIVE_SELFTEST=1: proves the bridge on a real
// JezoDrive page, then reports through IPC and the app exits.
(function () {
  'use strict';
  if (window.top !== window || location.origin !== 'https://jezodrive.duckdns.org') { return; }
  var report = function (data) {
    data.href = location.href;
    return window.__TAURI_INTERNALS__.invoke('jezo_selftest_report', { report: JSON.stringify(data) });
  };
  var native = window.JezoNative;
  if (!native) { report({ error: 'JezoNative missing' }); return; }
  var run = function () { native.takeFile().then(function (file) {
    var result = { platform: native.platform, version: native.version, print: typeof native.print };
    result.file = file ? { name: file.name, type: file.type, base64Length: file.data.length, head: file.data.slice(0, 40) } : null;
    return native.saveFile({ name: 'jezodrive-selftest.txt', type: 'text/plain', data: btoa('saved by the selftest') })
      .then(function (saved) { result.saved = saved; return report(result); });
  }).catch(function (err) { report({ error: String(err && err.message || err) }); }); };
  // JEZODRIVE_SELFTEST=wait: wait for a file from a second app start (single instance).
  if (window.__JEZO_SELFTEST_WAIT__) {
    window.addEventListener('jezo-native-file', run);
  } else {
    run();
  }
})();
