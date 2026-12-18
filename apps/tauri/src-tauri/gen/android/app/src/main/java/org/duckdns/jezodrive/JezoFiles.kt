package org.duckdns.jezodrive

import android.Manifest
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import android.webkit.MimeTypeMap
import androidx.core.content.ContextCompat
import androidx.core.content.IntentCompat
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.OutputStream
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

/**
 * Files opened with JezoDrive ("Open with", "Share") wait here until the page
 * takes them with JezoNative.takeFile(); files the page saves go to Downloads.
 * Data crosses the bridge as base64 chunks so big files never travel as one message.
 */
object JezoFiles {
  const val MAX_FILE = 200L * 1024 * 1024
  /** Bytes per chunk, a multiple of 3 so the base64 parts can be joined. */
  const val CHUNK = 3 * 1024 * 1024

  /** File types JezoDrive opens (also in the manifest's intent filters and tauri.conf.json). */
  val TYPES = linkedMapOf(
    "pdf" to "application/pdf",
    "docx" to "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx" to "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pptx" to "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "odt" to "application/vnd.oasis.opendocument.text",
    "ods" to "application/vnd.oasis.opendocument.spreadsheet",
    "odp" to "application/vnd.oasis.opendocument.presentation",
    "doc" to "application/msword",
    "xls" to "application/vnd.ms-excel",
    "ppt" to "application/vnd.ms-powerpoint",
    "md" to "text/markdown",
    "txt" to "text/plain",
  )
  private val TYPE_ALIASES = mapOf("text/x-markdown" to "md")

  class Pending(val name: String, val type: String, val bytes: ByteArray)
  class NeedsPermission : IOException("storage permission needed")
  private class Saving(val name: String, val out: OutputStream, val uri: Uri?, val file: File?, var size: Long = 0)

  private val queue = ConcurrentLinkedQueue<Pending>()
  private val taking = ConcurrentHashMap<Int, Pending>()
  private val saving = ConcurrentHashMap<Int, Saving>()
  private val ids = AtomicInteger()
  private val reader = Executors.newSingleThreadExecutor()

  private sealed class Read {
    class Ok(val file: Pending) : Read()
    object TooLarge : Read()
    object Unsupported : Read()
    object Failed : Read()
  }

  /** Reads the files of a VIEW, SEND or SEND_MULTIPLE intent off the UI thread. */
  fun readIntent(activity: MainActivity, intent: Intent, done: (Int) -> Unit) {
    val uris = mutableListOf<Uri>()
    var text: String? = null
    when (intent.action) {
      Intent.ACTION_VIEW -> intent.data?.let { uris.add(it) }
      Intent.ACTION_SEND -> {
        val stream = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)
        if (stream != null) uris.add(stream) else text = intent.getStringExtra(Intent.EXTRA_TEXT)
      }
      Intent.ACTION_SEND_MULTIPLE ->
        IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)?.let { uris.addAll(it) }
      else -> return
    }
    val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)
    if (uris.isEmpty() && text.isNullOrBlank()) return
    val intentType = intent.type
    reader.execute {
      var added = 0
      val problems = mutableSetOf<Int>()
      for (uri in uris) {
        when (val r = read(activity, uri, intentType)) {
          is Read.Ok -> { queue.add(r.file); added++ }
          Read.TooLarge -> problems.add(R.string.file_too_large)
          Read.Unsupported -> problems.add(R.string.file_unsupported)
          Read.Failed -> problems.add(R.string.file_read_failed)
        }
      }
      if (!text.isNullOrBlank()) {
        val base = subject?.takeIf { it.isNotBlank() }?.let { safeName(it) } ?: "Shared text"
        queue.add(Pending("$base.txt", "text/plain", text!!.toByteArray(Charsets.UTF_8)))
        added++
      }
      activity.runOnUiThread {
        problems.forEach { activity.toast(it) }
        done(added)
      }
    }
  }

  private fun read(context: Context, uri: Uri, intentType: String?): Read {
    if (uri.scheme != "content") return Read.Failed
    val resolver = context.contentResolver
    var name: String? = null
    var size = -1L
    try {
      resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
        if (c.moveToFirst()) {
          val n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          val s = c.getColumnIndex(OpenableColumns.SIZE)
          if (n >= 0 && !c.isNull(n)) name = c.getString(n)
          if (s >= 0 && !c.isNull(s)) size = c.getLong(s)
        }
      }
    } catch (e: Exception) { }
    var fileName = safeName(name ?: uri.lastPathSegment?.substringAfterLast('/') ?: "file")
    val reported = (resolver.getType(uri) ?: intentType ?: "").lowercase().substringBefore(';').trim()
    val ext = fileName.substringAfterLast('.', "").lowercase()
    val type: String
    if (TYPES.containsKey(ext)) {
      type = TYPES.getValue(ext)
    } else {
      val fromType = TYPE_ALIASES[reported] ?: TYPES.entries.firstOrNull { it.value == reported }?.key ?: return Read.Unsupported
      fileName = "$fileName.$fromType"
      type = TYPES.getValue(fromType)
    }
    if (size > MAX_FILE) return Read.TooLarge
    return try {
      val input = resolver.openInputStream(uri) ?: return Read.Failed
      input.use {
        val out = ByteArrayOutputStream(if (size in 1..MAX_FILE) size.toInt() else 64 * 1024)
        val buffer = ByteArray(256 * 1024)
        var total = 0L
        while (true) {
          val n = it.read(buffer)
          if (n < 0) break
          total += n
          if (total > MAX_FILE) return Read.TooLarge
          out.write(buffer, 0, n)
        }
        Read.Ok(Pending(fileName, type, out.toByteArray()))
      }
    } catch (e: SecurityException) {
      Read.Failed
    } catch (e: IOException) {
      Read.Failed
    } catch (e: OutOfMemoryError) {
      Read.TooLarge
    }
  }

  fun takeMeta(): JSONObject? {
    val file = queue.poll() ?: return null
    val id = ids.incrementAndGet()
    taking[id] = file
    return JSONObject()
      .put("id", id)
      .put("name", file.name)
      .put("type", file.type)
      .put("size", file.bytes.size)
      .put("chunks", maxOf(1, (file.bytes.size + CHUNK - 1) / CHUNK))
  }

  fun chunk(id: Int, index: Int): String {
    val file = taking[id] ?: throw IOException("unknown file")
    val start = index.toLong() * CHUNK
    if (start > file.bytes.size || (start == file.bytes.size.toLong() && start != 0L)) throw IOException("bad chunk")
    val end = minOf(start + CHUNK, file.bytes.size.toLong()).toInt()
    val data = Base64.encodeToString(file.bytes, start.toInt(), end - start.toInt(), Base64.NO_WRAP)
    if (end == file.bytes.size) taking.remove(id)
    return data
  }

  /** Starts a file in Downloads. Android 10+: MediaStore, no permission needed. */
  fun saveBegin(activity: MainActivity, rawName: String, rawType: String): Int {
    val name = safeName(rawName.ifBlank { "download" })
    val ext = name.substringAfterLast('.', "").lowercase()
    // The type follows the extension, so Android does not append another one.
    val type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: TYPES[ext]
      ?: rawType.ifBlank { "application/octet-stream" }
    val id = ids.incrementAndGet()
    if (Build.VERSION.SDK_INT >= 29) {
      val resolver = activity.contentResolver
      val values = ContentValues().apply {
        put(MediaStore.Downloads.DISPLAY_NAME, name)
        put(MediaStore.Downloads.MIME_TYPE, type)
        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
        put(MediaStore.Downloads.IS_PENDING, 1)
      }
      val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: throw IOException("no Downloads")
      val out = resolver.openOutputStream(uri) ?: run { resolver.delete(uri, null, null); throw IOException("cannot write") }
      saving[id] = Saving(name, out, uri, null)
    } else {
      if (ContextCompat.checkSelfPermission(activity, Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
        activity.runOnUiThread { activity.requestPermissions(arrayOf(Manifest.permission.WRITE_EXTERNAL_STORAGE)) { } }
        throw NeedsPermission()
      }
      @Suppress("DEPRECATION")
      val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
      dir.mkdirs()
      val file = uniqueFile(dir, name)
      saving[id] = Saving(file.name, FileOutputStream(file), null, file)
    }
    return id
  }

  fun saveChunk(id: Int, base64: String) {
    val s = saving[id] ?: throw IOException("unknown save")
    val bytes = Base64.decode(base64, Base64.DEFAULT)
    s.size += bytes.size
    if (s.size > 2 * MAX_FILE) throw IOException("too large")
    s.out.write(bytes)
  }

  fun saveAbort(context: Context, id: Int) {
    val s = saving.remove(id) ?: return
    try { s.out.close() } catch (e: IOException) { }
    s.uri?.let { try { context.contentResolver.delete(it, null, null) } catch (e: Exception) { } }
    s.file?.delete()
  }

  fun saveEnd(context: Context, id: Int): JSONObject {
    val s = saving.remove(id) ?: return JSONObject().put("ok", false)
    return try {
      s.out.close()
      var shownName = s.name
      if (s.uri != null) {
        val resolver = context.contentResolver
        resolver.update(s.uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
        resolver.query(s.uri, arrayOf(MediaStore.Downloads.DISPLAY_NAME), null, null, null)?.use { c ->
          if (c.moveToFirst() && !c.isNull(0)) shownName = c.getString(0)
        }
      } else if (s.file != null) {
        MediaScannerConnection.scanFile(context, arrayOf(s.file.path), null, null)
      }
      JSONObject().put("ok", true).put("path", "${Environment.DIRECTORY_DOWNLOADS}/$shownName")
    } catch (e: Exception) {
      saving[id] = s
      saveAbort(context, id)
      JSONObject().put("ok", false)
    }
  }

  /** Saves bytes in one go (data: URL downloads). */
  fun saveBytes(activity: MainActivity, name: String, type: String, bytes: ByteArray): JSONObject {
    val id = saveBegin(activity, name, type)
    saving[id]!!.out.write(bytes)
    return saveEnd(activity, id)
  }

  fun safeName(raw: String): String {
    var n = raw.substringAfterLast('/').substringAfterLast('\\')
      .map { if (it.isISOControl() || "<>:\"/\\|?*".indexOf(it) >= 0) '_' else it }
      .joinToString("").trim().trimStart('.')
    if (n.isEmpty()) n = "download"
    if (n.length > 180) {
      val ext = n.substringAfterLast('.', "").take(10)
      n = n.take(180 - ext.length - 1) + if (ext.isNotEmpty()) ".$ext" else ""
    }
    return n
  }

  private fun uniqueFile(dir: File, name: String): File {
    var file = File(dir, name)
    val stem = name.substringBeforeLast('.', name)
    val ext = name.substringAfterLast('.', "").let { if (it.isEmpty() || it == name) "" else ".$it" }
    var i = 1
    while (file.exists() && i < 10000) {
      file = File(dir, "$stem ($i)$ext")
      i++
    }
    return file
  }
}
