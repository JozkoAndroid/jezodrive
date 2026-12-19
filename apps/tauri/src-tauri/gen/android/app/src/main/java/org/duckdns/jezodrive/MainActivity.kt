package org.duckdns.jezodrive

import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.print.PrintAttributes
import android.print.PrintManager
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.content.ContextCompat
import androidx.core.graphics.ColorUtils
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/**
 * JezoDrive for Android. Tauri (wry) creates the WebView; this activity adds what
 * makes it feel like an app: splash screen, edge-to-edge with insets, system bar
 * colours, the offline screen, files from "Open with" and "Share", downloads,
 * printing and the update check. The page reaches us through [JezoBridge].
 */
class MainActivity : TauriActivity() {
  companion object {
    const val ORIGIN = "https://jezodrive.duckdns.org"
    const val DRIVE_URL = "$ORIGIN/drive/"
    const val LOCAL_START = "http://tauri.localhost/index.html"
  }

  var webView: WebView? = null
    private set
  private var root: FrameLayout? = null
  private var pageColor: Int? = null
  @Volatile var firstPageShown = false
  private lateinit var bridge: JezoBridge

  override fun onCreate(savedInstanceState: Bundle?) {
    val splash = installSplashScreen()
    val started = SystemClock.uptimeMillis()
    // Keep the system splash until the start page has painted (at most 2.5 s): no blank frame.
    splash.setKeepOnScreenCondition { !firstPageShown && SystemClock.uptimeMillis() - started < 2500 }
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT),
      navigationBarStyle = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT),
    )
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT >= 29) {
      window.isNavigationBarContrastEnforced = false
      window.isStatusBarContrastEnforced = false
    }
    bridge = JezoBridge(this)
    // Back: the page history first; on the first page the app goes to the background
    // (it stays loaded, like a browser tab). Without this, Android would close the
    // activity when the app was opened through "Open with" or on Android 11 and older.
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        val view = webView
        if (view != null && view.canGoBack()) view.goBack() else moveTaskToBack(true)
      }
    })
    if (savedInstanceState == null) handleIntent(intent)
    UpdateCheck.maybeCheck(this)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    this.webView = webView
    bridge.attach(webView)
    webView.setDownloadListener(JezoDownloads(this))
  }

  /**
   * wry calls this with its WebView once the WebView clients are set. We wrap the
   * client (offline screen) and put the WebView in a frame that keeps it clear of
   * the status bar, navigation bar, display cutout and keyboard.
   */
  override fun setContentView(view: View?) {
    if (view !is WebView || root != null) {
      super.setContentView(view)
      return
    }
    if (Build.VERSION.SDK_INT >= 26 || WebViewFeature.isFeatureSupported(WebViewFeature.GET_WEB_VIEW_CLIENT)) {
      view.webViewClient = JezoWebViewClient(this, WebViewCompat.getWebViewClient(view))
    }
    view.setBackgroundColor(themeBackground())
    (view.parent as? ViewGroup)?.removeView(view)
    val frame = FrameLayout(this)
    frame.addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    ViewCompat.setOnApplyWindowInsetsListener(frame) { v, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
      v.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
      WindowInsetsCompat.CONSUMED
    }
    root = frame
    super.setContentView(frame)
    applyBarColors()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    handleIntent(intent)
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    // Dark mode switched while running (uiMode is in configChanges).
    webView?.setBackgroundColor(themeBackground())
    applyBarColors()
  }

  private fun handleIntent(intent: Intent?) {
    if (intent == null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
    val link = siteLink(intent)
    if (link != null) {
      openLink(link)
      return
    }
    JezoFiles.readIntent(this, intent) { added -> if (added > 0) notifyPage() }
  }

  /** A JezoDrive link opened in another app (App Links), still to be shown. */
  @Volatile var pendingLink: String? = null

  private fun siteLink(intent: Intent): String? {
    if (intent.action != Intent.ACTION_VIEW) return null
    val data = intent.data ?: return null
    if (data.scheme != "https" || data.host?.lowercase() != "jezodrive.duckdns.org") return null
    return data.toString()
  }

  /**
   * Opens a shared link (with its #key) through the start page, which checks that
   * the site answers and shows the offline screen if not. Before the WebView exists
   * the start page picks the link up when it loads (JezoWebViewClient).
   */
  private fun openLink(link: String) {
    // Kept until the link's page really starts (JezoWebViewClient): if the
    // app's own start-up load replaces ours, the start page or the drive
    // sends it on. Without this the widget sometimes only opened the drive.
    pendingLink = link
    webView?.loadUrl(startWith(link))
  }

  fun startWith(link: String): String = "$LOCAL_START?next=" + android.net.Uri.encode(link)

  /** Files are waiting: the drive takes them now, other JezoDrive pages make way for the drive. */
  fun notifyPage() {
    val view = webView ?: return
    val url = view.url ?: return
    when {
      url.startsWith(DRIVE_URL) -> view.evaluateJavascript("window.dispatchEvent(new Event('jezo-native-file'))", null)
      url.startsWith("$ORIGIN/") -> view.loadUrl(DRIVE_URL)
      // The start page and the offline screen open the drive by themselves.
    }
  }

  fun showOffline(view: WebView, failedUrl: String) {
    view.stopLoading()
    view.loadUrl("$LOCAL_START?offline=1&next=" + android.net.Uri.encode(failedUrl))
  }

  /** Old WebViews without document-start scripts get the bridge when a page starts. */
  fun bridgeFallback(view: WebView, url: String) = bridge.fallback(view, url)

  fun print() {
    val view = webView ?: return
    val printManager = getSystemService(PRINT_SERVICE) as PrintManager
    printManager.print("JezoDrive", view.createPrintDocumentAdapter("JezoDrive"), PrintAttributes.Builder().build())
  }

  fun toast(resId: Int) {
    Toast.makeText(this, resId, Toast.LENGTH_SHORT).show()
  }

  fun themeBackground(): Int = ContextCompat.getColor(this, R.color.jezo_bg)

  /** The page's <meta name="theme-color">, or null for the app's own background. */
  fun setPageColor(color: Int?) {
    pageColor = color
    applyBarColors()
  }

  private fun applyBarColors() {
    val color = pageColor ?: themeBackground()
    root?.setBackgroundColor(color)
    window.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(color))
    val light = ColorUtils.calculateLuminance(color) > 0.5
    WindowCompat.getInsetsController(window, window.decorView).apply {
      isAppearanceLightStatusBars = light
      isAppearanceLightNavigationBars = light
    }
  }
}
