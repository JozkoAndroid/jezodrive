// SPDX-License-Identifier: AGPL-3.0-or-later
package org.duckdns.jezodrive

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

/**
 * Home-screen widget: "+ Document" and "+ Slides" open the new-document
 * screen (blank or a template, then Create), the logo opens the drive. Each
 * button sends the same https link a shared link would
 * (MainActivity.handleIntent), so it goes through the start page and its
 * offline screen.
 */
class JezoWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val views = RemoteViews(context.packageName, R.layout.jezo_widget)
    views.setOnClickPendingIntent(R.id.widget_drive, open(context, 1, MainActivity.DRIVE_URL))
    views.setOnClickPendingIntent(R.id.widget_doc, open(context, 2, MainActivity.ORIGIN + "/doc/"))
    views.setOnClickPendingIntent(R.id.widget_slides, open(context, 3, MainActivity.ORIGIN + "/slide/"))
    ids.forEach { manager.updateAppWidget(it, views) }
  }

  private fun open(context: Context, code: Int, url: String): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url), context, MainActivity::class.java)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(context, code, intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }
}
