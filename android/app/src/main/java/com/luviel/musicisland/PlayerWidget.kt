package com.luviel.musicisland

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.widget.RemoteViews

/** Виджет на рабочем столе: что играет и кнопки. Данные берёт у PlaybackService (его пополняет страница острова). */
class PlayerWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
        val v = views(ctx)
        for (id in ids) mgr.updateAppWidget(id, v)
    }

    companion object {
        fun refresh(ctx: Context) {
            val m = AppWidgetManager.getInstance(ctx)
            val ids = m.getAppWidgetIds(ComponentName(ctx, PlayerWidget::class.java))
            if (ids.isEmpty()) return
            val v = views(ctx)
            for (id in ids) m.updateAppWidget(id, v)
        }

        private fun action(ctx: Context, a: String, code: Int) = PendingIntent.getForegroundService(
            ctx, 100 + code, Intent(ctx, PlaybackService::class.java).setAction(a),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        private fun views(ctx: Context): RemoteViews {
            val v = RemoteViews(ctx.packageName, R.layout.widget_player)
            val idle = PlaybackService.title.isEmpty() && PlaybackService.artist.isEmpty()
            v.setTextViewText(R.id.w_title, if (idle) "Music Island" else PlaybackService.title)
            v.setTextViewText(R.id.w_artist, if (idle) "Нажмите, чтобы открыть" else PlaybackService.artist)
            val c = PlaybackService.cover
            if (c != null) v.setImageViewBitmap(R.id.w_cover, Bitmap.createScaledBitmap(c, 160, 160, true))
            else v.setImageViewResource(R.id.w_cover, android.R.color.transparent)
            v.setImageViewResource(R.id.w_play, if (PlaybackService.playing) R.drawable.ic_pause else R.drawable.ic_play)
            v.setOnClickPendingIntent(R.id.w_prev, action(ctx, PlaybackService.A_PREV, 1))
            v.setOnClickPendingIntent(R.id.w_play, action(ctx, PlaybackService.A_TOGGLE, 2))
            v.setOnClickPendingIntent(R.id.w_next, action(ctx, PlaybackService.A_NEXT, 3))
            v.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(ctx, 99, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
            return v
        }
    }
}
