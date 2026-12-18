package org.duckdns.jezodrive

import android.Manifest
import android.app.DownloadManager
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.util.Base64
import android.webkit.CookieManager
import android.webkit.DownloadListener
import android.webkit.URLUtil
import androidx.core.content.ContextCompat
import java.net.URLDecoder

/**
 * Downloads the WebView cannot do by itself:
 * http(s) go to the system DownloadManager (with the session cookies),
 * data: URLs are written directly, blob: URLs of the main frame go through
 * JezoNative.saveFile. The website calls saveFile itself for its own exports.
 */
class JezoDownloads(private val activity: MainActivity) : DownloadListener {
  override fun onDownloadStart(url: String, userAgent: String?, contentDisposition: String?, mimeType: String?, contentLength: Long) {
    val name = JezoFiles.safeName(URLUtil.guessFileName(url, contentDisposition, mimeType))
    when {
      url.startsWith("blob:") -> activity.webView?.evaluateJavascript(
        JezoBridge.blobDownloadScript(url, name, mimeType ?: ""), null)
      url.startsWith("data:") -> saveDataUrl(url, name)
      url.startsWith("http://") || url.startsWith("https://") -> enqueue(url, userAgent, name, mimeType)
    }
  }

  private fun enqueue(url: String, userAgent: String?, name: String, mimeType: String?) {
    if (Build.VERSION.SDK_INT < 29 &&
      ContextCompat.checkSelfPermission(activity, Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
      activity.requestPermissions(arrayOf(Manifest.permission.WRITE_EXTERNAL_STORAGE)) { }
      activity.toast(R.string.storage_permission)
      return
    }
    try {
      val request = DownloadManager.Request(Uri.parse(url)).apply {
        CookieManager.getInstance().getCookie(url)?.let { addRequestHeader("Cookie", it) }
        userAgent?.let { addRequestHeader("User-Agent", it) }
        if (!mimeType.isNullOrBlank()) setMimeType(mimeType)
        setTitle(name)
        setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
        setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
      }
      (activity.getSystemService(android.content.Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
      activity.toast(R.string.download_started)
    } catch (e: Exception) {
      activity.toast(R.string.save_failed)
    }
  }

  private fun saveDataUrl(url: String, name: String) {
    Thread {
      val ok = try {
        val header = url.substringBefore(',')
        val payload = url.substringAfter(',')
        val type = header.removePrefix("data:").substringBefore(';')
        val bytes = if (header.endsWith(";base64")) Base64.decode(payload, Base64.DEFAULT)
        else URLDecoder.decode(payload, "UTF-8").toByteArray()
        JezoFiles.saveBytes(activity, name, type, bytes).optBoolean("ok")
      } catch (e: Exception) { false }
      activity.runOnUiThread { activity.toast(if (ok) R.string.saved_to_downloads else R.string.save_failed) }
    }.start()
  }
}
