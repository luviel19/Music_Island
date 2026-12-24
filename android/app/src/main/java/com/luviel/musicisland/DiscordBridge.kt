package com.luviel.musicisland

import android.app.Activity
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import org.json.JSONObject
import java.lang.ref.WeakReference

/** Local RPC to an installed Discord client. The SDK is optional for open-source builds. */
internal object DiscordBridge {
    private val handler = Handler(Looper.getMainLooper())
    private var activity = WeakReference<Activity>(null)
    private var initialized = false
    private var active = false
    private var sentAt = 0L
    private var previous: String? = null
    private var previousStart = 0L
    var status = "idle"
        private set

    private external fun publish(appId: Long, title: ByteArray, artist: ByteArray,
                                 cover: ByteArray, badge: ByteArray, service: ByteArray,
                                 url: ByteArray, start: Long, end: Long)
    private external fun pump(): Int
    private external fun clear()

    fun attach(owner: Activity) {
        if (!BuildConfig.DISCORD_SDK) return
        activity = WeakReference(owner)
        if (initialized) runCatching { DiscordSdk.attach(owner) }.onFailure {
            stop()
            initialized = false
            status = "error"
        }
    }
    private val callbacks = object : Runnable {
        override fun run() {
            if (!active) return
            val result = runCatching { pump() }.getOrDefault(-1)
            status = when {
                result == 1 -> "direct"
                result < 0 || SystemClock.elapsedRealtime() - sentAt > 7000 -> "waiting"
                else -> "sending"
            }
            handler.postDelayed(this, if (status == "sending") 75L else 500L)
        }
    }
    private val expire = Runnable { stop() }

    fun stop() {
        handler.removeCallbacks(callbacks)
        handler.removeCallbacks(expire)
        if (active) runCatching { clear() }
        active = false
        previous = null
        status = "idle"
    }

    fun update(track: JSONObject?): String {
        if (track == null) { stop(); return status }
        if (!BuildConfig.DISCORD_SDK) return "unavailable"
        if (!initialized) {
            val current = activity.get() ?: return "setup".also { status = it }
            initialized = runCatching {
                System.loadLibrary("discord_partner_sdk")
                System.loadLibrary("mi_discord")
                DiscordSdk.attach(current)
            }.isSuccess
            if (!initialized) return "error".also { status = it }
        }
        val title = track.optString("title").trim()
        if (title.isEmpty()) { stop(); return status }
        val artist = track.optString("displayState").ifBlank { track.optString("artists").ifBlank { "Music Island" } }
        val paused = track.optBoolean("paused")
        val duration = track.optLong("durationMs").coerceIn(0L,86_400_000L)
        val position = track.optLong("currentMs").coerceIn(0L,duration)
        val start = if (!paused && duration > 0) System.currentTimeMillis() - position else 0L
        val assets = track.optJSONObject("displayAssets")
        val cover = assets?.optString("large_image") ?: track.optString("cover")
        val badge = assets?.optString("small_image").orEmpty()
        val service = assets?.optString("small_text").orEmpty()
        val url = track.optString("url")
        val signature = listOf(title,artist,cover,badge,service,url,duration).joinToString("\u0000")
        handler.removeCallbacks(expire)
        handler.postDelayed(expire, if(!paused && duration > 0) minOf(26000L,duration-position+3500L) else 26000L)
        if (previous == signature && kotlin.math.abs(previousStart-start) <= 2500 && status == "direct")
            return status
        fun label(s: String) = (if (s.length < 2) "$s ♪" else s).toByteArray()
        try {
            active = true
            previous = signature
            previousStart = start
            sentAt = SystemClock.elapsedRealtime()
            publish(BuildConfig.DISCORD_ID, label(title), label(artist), cover.toByteArray(),
                    badge.toByteArray(), service.toByteArray(), url.toByteArray(),
                    start, if (paused) 0L else start+duration)
            status = "sending"
            handler.removeCallbacks(callbacks)
            handler.post(callbacks)
        } catch (_: LinkageError) {
            stop()
            status = "error"
        }
        return status
    }
}
