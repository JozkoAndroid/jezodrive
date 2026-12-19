package org.duckdns.jezodrive

import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.os.Message
import android.view.KeyEvent
import android.webkit.ClientCertRequest
import android.webkit.HttpAuthHandler
import android.webkit.RenderProcessGoneDetail
import android.webkit.SafeBrowsingResponse
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.annotation.RequiresApi

/**
 * Wraps wry's WebViewClient (which serves the start page and Tauri's IPC) and
 * passes every call on to it. Added: the offline screen instead of the
 * WebView's error page, and the system bar colour reset on our own pages.
 */
class JezoWebViewClient(
  private val activity: MainActivity,
  private val inner: WebViewClient,
) : WebViewClient() {

  private fun isSite(url: Uri?): Boolean {
    val host = url?.host?.lowercase() ?: return false
    return url.scheme == "https" && (host == "jezodrive.duckdns.org" || host == "sandbox.jezodrive.duckdns.org")
  }

  private fun isNetworkError(error: WebResourceError): Boolean {
    return when (error.errorCode) {
      ERROR_HOST_LOOKUP, ERROR_CONNECT, ERROR_TIMEOUT, ERROR_IO -> true
      ERROR_UNKNOWN -> {
        val text = error.description?.toString() ?: ""
        listOf("INTERNET_DISCONNECTED", "NETWORK_CHANGED", "ADDRESS_UNREACHABLE", "NAME_NOT_RESOLVED", "CONNECTION_")
          .any { text.contains(it) }
      }
      else -> false
    }
  }

  override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
    if (request.isForMainFrame && isSite(request.url) && isNetworkError(error)) {
      activity.showOffline(view, request.url.toString())
      return
    }
    inner.onReceivedError(view, request, error)
  }

  override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, errorResponse: WebResourceResponse) {
    inner.onReceivedHttpError(view, request, errorResponse)
    // nginx answers 502/503/504 while JezoDrive itself is down.
    if (request.isForMainFrame && isSite(request.url) && errorResponse.statusCode in 502..504) {
      activity.showOffline(view, request.url.toString())
    }
  }

  override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
    // A link that opened the app (widget, shared link) and has not shown yet.
    // Done once its page starts; a plain start page or the drive that starts
    // instead (app start-up, or a load that replaced ours) goes to it.
    val link = activity.pendingLink
    if (link != null) {
      if (url.startsWith(link.substringBefore('#'))) {
        activity.pendingLink = null
      } else if ((url.startsWith(MainActivity.LOCAL_START) && !url.contains("next=")) || url == MainActivity.DRIVE_URL) {
        view.post { view.loadUrl(activity.startWith(link)) }
      }
    }
    if (!url.startsWith(MainActivity.ORIGIN + "/")) activity.setPageColor(null)
    inner.onPageStarted(view, url, favicon)
    activity.bridgeFallback(view, url)
  }

  override fun onPageFinished(view: WebView, url: String) {
    activity.firstPageShown = true
    inner.onPageFinished(view, url)
  }

  override fun onPageCommitVisible(view: WebView, url: String) {
    activity.firstPageShown = true
    inner.onPageCommitVisible(view, url)
  }

  // Everything below only forwards to wry's client.
  override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
    inner.shouldInterceptRequest(view, request)

  override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
    inner.shouldOverrideUrlLoading(view, request)

  override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) =
    inner.doUpdateVisitedHistory(view, url, isReload)

  override fun onLoadResource(view: WebView, url: String) = inner.onLoadResource(view, url)

  override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) =
    inner.onReceivedSslError(view, handler, error)

  override fun onReceivedHttpAuthRequest(view: WebView, handler: HttpAuthHandler, host: String?, realm: String?) =
    inner.onReceivedHttpAuthRequest(view, handler, host, realm)

  override fun onReceivedClientCertRequest(view: WebView, request: ClientCertRequest) =
    inner.onReceivedClientCertRequest(view, request)

  override fun onFormResubmission(view: WebView, dontResend: Message, resend: Message) =
    inner.onFormResubmission(view, dontResend, resend)

  @RequiresApi(26)
  override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean =
    inner.onRenderProcessGone(view, detail)

  @RequiresApi(27)
  override fun onSafeBrowsingHit(view: WebView, request: WebResourceRequest, threatType: Int, callback: SafeBrowsingResponse) =
    inner.onSafeBrowsingHit(view, request, threatType, callback)

  override fun onScaleChanged(view: WebView, oldScale: Float, newScale: Float) =
    inner.onScaleChanged(view, oldScale, newScale)

  override fun shouldOverrideKeyEvent(view: WebView, event: KeyEvent): Boolean =
    inner.shouldOverrideKeyEvent(view, event)

  override fun onUnhandledKeyEvent(view: WebView, event: KeyEvent) = inner.onUnhandledKeyEvent(view, event)

  override fun onReceivedLoginRequest(view: WebView, realm: String, account: String?, args: String) =
    inner.onReceivedLoginRequest(view, realm, account, args)
}
