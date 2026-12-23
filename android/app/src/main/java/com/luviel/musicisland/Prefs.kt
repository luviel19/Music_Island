package com.luviel.musicisland

import android.content.Context
import android.content.SharedPreferences

/** Настройки острова: включён ли он, где стоит (отступ сверху и сдвиг вбок, в dp) и прячется ли в полноэкранных приложениях. */
object Prefs {
    const val ENABLED = "enabled"
    const val TOP = "top_dp"
    const val X = "x_dp"
    const val HIDE_FS = "hide_fullscreen"
    const val MEDIA_NOTIF = "media_notification"

    fun of(ctx: Context): SharedPreferences = ctx.getSharedPreferences("island", Context.MODE_PRIVATE)

    fun enabled(ctx: Context) = of(ctx).getBoolean(ENABLED, true)
    fun top(ctx: Context) = of(ctx).getInt(TOP, 8)
    fun x(ctx: Context) = of(ctx).getInt(X, 0)
    fun hideFullscreen(ctx: Context) = of(ctx).getBoolean(HIDE_FS, true)
    /** Уведомление-плеер (экран блокировки, шторка). Без него остров Xiaomi не дублирует музыку. */
    fun mediaNotification(ctx: Context) = of(ctx).getBoolean(MEDIA_NOTIF, true)
}
