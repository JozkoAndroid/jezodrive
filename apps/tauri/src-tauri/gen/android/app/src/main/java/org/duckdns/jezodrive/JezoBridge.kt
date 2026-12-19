package org.duckdns.jezodrive

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.HapticFeedbackConstants
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * window.JezoNative for Android. The page talks to us through a WebMessageListener
 * that only the main frame of https://jezodrive.duckdns.org can reach; the
 * document-start script below wraps it in the promise API the website uses:
 *
 *   JezoNative.platform, .version, .takeFile(), .saveFile(file), .openExternal(url), .print(), .haptic()
 */
class JezoBridge(private val activity: MainActivity) {
  private val main = Handler(Looper.getMainLooper())
  private val worker = Executors.newSingleThreadExecutor()
  private var documentStartScript = false

  @SuppressLint("RestrictedApi")
  fun attach(webView: WebView) {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
      // Very old System WebView: no bridge. Opening, saving and printing from the page are then unavailable.
      return
    }
    WebViewCompat.addWebMessageListener(webView, "__jezoBridge", setOf(MainActivity.ORIGIN)) { _, message, origin, isMainFrame, reply ->
      if (isMainFrame && origin.toString().trimEnd('/') == MainActivity.ORIGIN) handle(message, reply)
    }
    if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
      WebViewCompat.addDocumentStartJavaScript(webView, script(), setOf(MainActivity.ORIGIN))
      documentStartScript = true
    }
  }

  fun fallback(view: WebView, url: String) {
    if (!documentStartScript && url.startsWith(MainActivity.ORIGIN + "/") &&
      WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
      view.evaluateJavascript(script(), null)
    }
  }

  private fun handle(message: WebMessageCompat, reply: JavaScriptReplyProxy) {
    val request = try { JSONObject(message.data ?: return) } catch (e: Exception) { return }
    val id = request.optInt("id")
    val args = request.optJSONObject("args") ?: JSONObject()
    val respond = { result: Any?, error: String? ->
      val out = JSONObject().put("id", id)
      if (error != null) out.put("error", error) else out.put("result", result ?: JSONObject.NULL)
      main.post { try { reply.postMessage(out.toString()) } catch (e: Exception) { } }
    }
    when (request.optString("cmd")) {
      "takeFile" -> respond(JezoFiles.takeMeta(), null)
      "chunk" -> worker.execute {
        try { respond(JezoFiles.chunk(args.getInt("id"), args.getInt("index")), null) }
        catch (e: Exception) { respond(null, e.message ?: "chunk failed") }
      }
      "saveBegin" -> worker.execute {
        try { respond(JezoFiles.saveBegin(activity, args.optString("name"), args.optString("type")), null) }
        catch (e: Exception) {
          main.post { activity.toast(if (e is JezoFiles.NeedsPermission) R.string.storage_permission else R.string.save_failed) }
          respond(null, e.message ?: "save failed")
        }
      }
      "saveChunk" -> worker.execute {
        try { JezoFiles.saveChunk(args.getInt("id"), args.getString("data")); respond(true, null) }
        catch (e: Exception) { JezoFiles.saveAbort(activity, args.optInt("id")); respond(null, e.message ?: "save failed") }
      }
      "saveEnd" -> worker.execute {
        val result = JezoFiles.saveEnd(activity, args.getInt("id"))
        main.post { activity.toast(if (result.optBoolean("ok")) R.string.saved_to_downloads else R.string.save_failed) }
        respond(result, null)
      }
      "openExternal" -> main.post {
        openExternal(args.optString("url"))
        respond(true, null)
      }
      "print" -> main.post {
        activity.print()
        respond(true, null)
      }
      "themeColor" -> main.post { activity.setPageColor(parseColor(args.optString("color"))) }
      // A press and hold that opened a menu: the system's long-press buzz
      // (follows the phone's touch feedback setting, needs no permission)
      "haptic" -> main.post { activity.webView?.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS) }
      "downloadFailed" -> main.post { activity.toast(R.string.save_failed) }
    }
  }

  private fun openExternal(url: String) {
    val uri = Uri.parse(url)
    if (uri.scheme !in setOf("http", "https", "mailto", "tel")) return
    try {
      activity.startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE))
    } catch (e: ActivityNotFoundException) { }
  }

  private fun parseColor(value: String): Int? {
    val v = value.trim()
    if (v.isEmpty()) return null
    Regex("""rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\s*\)""").matchEntire(v)?.let { m ->
      val alpha = m.groupValues[4].toDoubleOrNull() ?: 1.0
      if (alpha < 0.5) return null
      return Color.rgb(m.groupValues[1].toInt().coerceIn(0, 255), m.groupValues[2].toInt().coerceIn(0, 255), m.groupValues[3].toInt().coerceIn(0, 255))
    }
    return try {
      val hex = if (Regex("#[0-9a-fA-F]{3}").matches(v)) "#" + v.drop(1).map { "$it$it" }.joinToString("") else v
      Color.parseColor(hex)
    } catch (e: IllegalArgumentException) { null }
  }

  private fun script(): String = BRIDGE_JS.replace("__JEZO_VERSION__", BuildConfig.VERSION_NAME)

  companion object {
    private val BRIDGE_JS = """
(function () {
  'use strict';
  if (window.top !== window || location.origin !== 'https://jezodrive.duckdns.org' || window.JezoNative) { return; }
  var seq = 0, waiting = {}, bridge = null;
  function connect() {
    if (bridge) { return bridge; }
    bridge = window.__jezoBridge || null;
    if (bridge) {
      bridge.onmessage = function (event) {
        var msg;
        try { msg = JSON.parse(event.data); } catch (e) { return; }
        var w = waiting[msg.id];
        if (!w) { return; }
        delete waiting[msg.id];
        if (msg.error) { w.reject(new Error(msg.error)); } else { w.resolve(msg.result); }
      };
    }
    return bridge;
  }
  function call(cmd, args) {
    return new Promise(function (resolve, reject) {
      var b = connect();
      if (!b) { reject(new Error('JezoDrive app bridge is not available')); return; }
      var id = ++seq;
      waiting[id] = { resolve: resolve, reject: reject };
      b.postMessage(JSON.stringify({ id: id, cmd: cmd, args: args || {} }));
    });
  }
  function cleanBase64(data) {
    data = String(data || '');
    var comma = data.indexOf(',');
    if (data.slice(0, 5) === 'data:' && comma > 0) { data = data.slice(comma + 1); }
    return data.replace(/\s+/g, '');
  }
  var SAVE_CHUNK = 4 * 1024 * 1024;
  var api = {
    platform: 'android',
    version: '__JEZO_VERSION__',
    takeFile: function () {
      return call('takeFile').then(function (meta) {
        if (!meta) { return null; }
        var parts = [];
        var next = function (i) {
          if (i >= meta.chunks) { return { name: meta.name, type: meta.type, data: parts.join('') }; }
          return call('chunk', { id: meta.id, index: i }).then(function (part) { parts.push(part); return next(i + 1); });
        };
        return next(0);
      });
    },
    saveFile: function (file) {
      file = file || {};
      var data = cleanBase64(file.data);
      return call('saveBegin', { name: String(file.name || 'download'), type: String(file.type || '') }).then(function (id) {
        var send = function (offset) {
          return call('saveChunk', { id: id, data: data.slice(offset, offset + SAVE_CHUNK) }).then(function () {
            if (offset + SAVE_CHUNK >= data.length) { return call('saveEnd', { id: id }); }
            return send(offset + SAVE_CHUNK);
          });
        };
        return send(0);
      }).catch(function (err) {
        console.error('JezoNative.saveFile', err);
        return { ok: false };
      });
    },
    openExternal: function (url) { call('openExternal', { url: String(url) }).catch(function () {}); },
    print: function () { call('print').catch(function () {}); },
    haptic: function () { call('haptic').catch(function () {}); }
  };
  Object.defineProperty(window, 'JezoNative', { value: Object.freeze(api), writable: false, configurable: false, enumerable: false });

  // System bar colour: the page's <meta name="theme-color"> when it has one.
  var lastColor = null;
  function reportColor() {
    var meta = document.querySelector('meta[name="theme-color"]');
    var color = meta ? (meta.getAttribute('content') || '') : '';
    if (color === lastColor) { return; }
    lastColor = color;
    call('themeColor', { color: color }).catch(function () {});
  }
  document.addEventListener('DOMContentLoaded', function () {
    reportColor();
    new MutationObserver(reportColor).observe(document.head || document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['content', 'name'] });
  });
})();
"""

    /** Saves a blob: download made by the main frame through saveFile (the WebView cannot download blobs itself). */
    fun blobDownloadScript(url: String, name: String, type: String): String = """
(function (url, name, type) {
  if (!window.JezoNative) { return; }
  fetch(url).then(function (r) { return r.blob(); }).then(function (blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result)); };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }).then(function (dataUrl) {
    return window.JezoNative.saveFile({ name: name, type: type || '', data: dataUrl.slice(dataUrl.indexOf(',') + 1) });
  }).catch(function () {
    if (window.__jezoBridge) { window.__jezoBridge.postMessage(JSON.stringify({ id: 0, cmd: 'downloadFailed' })); }
  });
})(${JSONObject.quote(url)}, ${JSONObject.quote(name)}, ${JSONObject.quote(type)});
"""
  }
}
