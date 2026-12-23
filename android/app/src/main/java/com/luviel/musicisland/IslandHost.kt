package com.luviel.musicisland

import android.content.Context
import android.content.SharedPreferences

/**
 * Хозяин единственного острова. Предпочтительно окно создаёт служба специальных возможностей (оно поверх строки
 * состояния); если она не включена, остров рисуется обычным оверлеем из сервиса уведомлений, чуть ниже края экрана.
 */
object IslandHost {
    private var island: WebIsland? = null
    private var viaAccessibility = false
    private var prefs: SharedPreferences? = null
    private val prefsListener = SharedPreferences.OnSharedPreferenceChangeListener { _, _ -> island?.applyPrefs() }

    fun attach(ctx: Context, accessibility: Boolean) {
        if (island != null && (viaAccessibility || !accessibility)) return
        Dbg.init(ctx); Dbg.log("attach accessibility=$accessibility (старый остров: ${island != null})")
        island?.release()
        prefs?.unregisterOnSharedPreferenceChangeListener(prefsListener)
        prefs = Prefs.of(ctx).also { it.registerOnSharedPreferenceChangeListener(prefsListener) }
        island = WebIsland(ctx, accessibility)
        viaAccessibility = accessibility
        MediaWatcher.start(ctx)
        if (!scrobbleHook) {
            scrobbleHook = true
            val app = ctx.applicationContext
            MediaWatcher.addListener { // чужие плееры (Spotify и др.) тоже уходят в Last.fm
                val i = MediaWatcher.info
                Scrobbler.feed(app, "media", i?.title ?: "", i?.artist ?: "", ((i?.durationMs ?: 0L) / 1000).toInt(), MediaWatcher.playing)
            }
        }
    }
    private var scrobbleHook = false

    fun suspend(on: Boolean) { island?.suspend(on) }
    fun screenshotPreview() { island?.screenshotPreview() }
    fun foreground(pkg:String){island?.foreground(pkg)}
    fun command(name: String) { island?.command(name) }

    fun detach(accessibility: Boolean) {
        if (island == null || viaAccessibility != accessibility) return
        Dbg.log("detach accessibility=$accessibility")
        island?.release()
        island = null
        prefs?.unregisterOnSharedPreferenceChangeListener(prefsListener)
        prefs = null
        if (accessibility) MediaListener.instance?.let { attach(it, false) } // служба выключена: возвращаемся к обычному окну
    }
}
