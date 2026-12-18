// window.JezoNative for the Windows app. Injected into every page before page
// scripts run; it only acts in the main frame of https://jezodrive.duckdns.org.
(function () {
  'use strict';
  if (window.top !== window || location.origin !== 'https://jezodrive.duckdns.org' || window.JezoNative) {
    return;
  }
  var SAVE_CHUNK = 4 * 1024 * 1024; // characters of base64, a multiple of 4
  function invoke(cmd, args) {
    var internals = window.__TAURI_INTERNALS__;
    if (!internals || typeof internals.invoke !== 'function') {
      return Promise.reject(new Error('JezoDrive app bridge is not ready'));
    }
    return internals.invoke(cmd, args || {});
  }
  function cleanBase64(data) {
    data = String(data || '');
    var comma = data.indexOf(',');
    if (data.slice(0, 5) === 'data:' && comma > 0) { data = data.slice(comma + 1); }
    return data.replace(/\s+/g, '');
  }
  var api = {
    platform: '__JEZO_PLATFORM__',
    version: '__JEZO_VERSION__',
    takeFile: function () {
      return invoke('jezo_take_file').then(function (meta) {
        if (!meta) { return null; }
        var parts = [];
        var next = function (i) {
          if (i >= meta.chunks) {
            return { name: meta.name, type: meta.type, data: parts.join('') };
          }
          return invoke('jezo_file_chunk', { id: meta.id, index: i }).then(function (part) {
            parts.push(part);
            return next(i + 1);
          });
        };
        return next(0);
      });
    },
    saveFile: function (file) {
      file = file || {};
      var data = cleanBase64(file.data);
      return invoke('jezo_save_begin', { name: String(file.name || 'download') }).then(function (id) {
        var send = function (offset) {
          if (offset >= data.length && offset > 0) { return invoke('jezo_save_end', { id: id }); }
          var part = data.slice(offset, offset + SAVE_CHUNK);
          return invoke('jezo_save_chunk', { id: id, data: part }).then(function () {
            if (offset + SAVE_CHUNK >= data.length) { return invoke('jezo_save_end', { id: id }); }
            return send(offset + SAVE_CHUNK);
          });
        };
        return send(0);
      }).catch(function (err) {
        console.error('JezoNative.saveFile', err);
        return { ok: false };
      });
    },
    openExternal: function (url) {
      invoke('jezo_open_external', { url: String(url) }).catch(function (err) {
        console.error('JezoNative.openExternal', err);
      });
    },
    print: function () {
      window.print();
    }
  };
  Object.defineProperty(window, 'JezoNative', {
    value: Object.freeze(api),
    writable: false,
    configurable: false,
    enumerable: false
  });
})();
