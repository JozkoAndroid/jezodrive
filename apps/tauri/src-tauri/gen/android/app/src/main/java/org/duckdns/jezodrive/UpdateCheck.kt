package org.duckdns.jezodrive

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.appcompat.app.AlertDialog
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Android cannot use Tauri's updater. At most once a day we ask GitHub for the
 * newest app release (tags app-vX.Y.Z) and offer the APK download in the browser.
 */
object UpdateCheck {
  private const val API = "https://api.github.com/repos/JozkoAndroid/jezodrive/releases"
  private const val APK = "https://github.com/JozkoAndroid/jezodrive/releases/latest/download/JezoDrive.apk"
  private const val DAY = 24L * 60 * 60 * 1000

  fun maybeCheck(activity: Activity) {
    val prefs = activity.getSharedPreferences("jezodrive", Context.MODE_PRIVATE)
    val now = System.currentTimeMillis()
    if (now - prefs.getLong("updateCheckedAt", 0) < DAY) return
    Thread {
      val latest = try { latestVersion() } catch (e: Exception) { return@Thread }
      // Counted only when GitHub answered, so an offline start checks again next time.
      prefs.edit().putLong("updateCheckedAt", now).apply()
      if (latest == null) return@Thread
      val current = BuildConfig.VERSION_NAME
      if (compare(latest, current) <= 0) return@Thread
      activity.runOnUiThread {
        if (activity.isFinishing || activity.isDestroyed) return@runOnUiThread
        AlertDialog.Builder(activity)
          .setTitle(R.string.update_title)
          .setMessage(activity.getString(R.string.update_message, latest, current))
          .setPositiveButton(R.string.update_download) { _, _ ->
            try { activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(APK))) } catch (e: ActivityNotFoundException) { }
          }
          .setNegativeButton(R.string.update_later, null)
          .show()
      }
    }.start()
  }

  /** The response body, or null for 404 (no release yet). */
  private fun get(url: String): String? {
    val conn = URL(url).openConnection() as HttpURLConnection
    conn.connectTimeout = 10000
    conn.readTimeout = 10000
    conn.setRequestProperty("Accept", "application/vnd.github+json")
    conn.setRequestProperty("User-Agent", "JezoDrive-Android")
    try {
      if (conn.responseCode == 404) return null
      if (conn.responseCode != 200) throw java.io.IOException("HTTP ${conn.responseCode}")
      return conn.inputStream.bufferedReader().use { it.readText() }
    } finally {
      conn.disconnect()
    }
  }

  /** The newest published app release, as "1.2.3". */
  private fun latestVersion(): String? {
    get("$API/latest")?.let { body -> versionOf(JSONObject(body))?.let { return it } }
    // "latest" is another kind of release: look through the recent ones.
    val list = JSONArray(get("$API?per_page=50") ?: return null)
    var best: String? = null
    for (i in 0 until list.length()) {
      val v = versionOf(list.getJSONObject(i)) ?: continue
      if (best == null || compare(v, best) > 0) best = v
    }
    return best
  }

  private fun versionOf(release: JSONObject): String? {
    if (release.optBoolean("draft") || release.optBoolean("prerelease")) return null
    val tag = release.optString("tag_name")
    if (!tag.startsWith("app-v")) return null
    val v = tag.removePrefix("app-v")
    return if (Regex("""\d+\.\d+\.\d+""").matches(v)) v else null
  }

  fun compare(a: String, b: String): Int {
    val x = a.substringBefore('-').split('.').map { it.toIntOrNull() ?: 0 }
    val y = b.substringBefore('-').split('.').map { it.toIntOrNull() ?: 0 }
    for (i in 0 until maxOf(x.size, y.size)) {
      val d = x.getOrElse(i) { 0 }.compareTo(y.getOrElse(i) { 0 })
      if (d != 0) return d
    }
    return 0
  }
}
