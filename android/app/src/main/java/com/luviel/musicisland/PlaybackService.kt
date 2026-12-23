package com.luviel.musicisland

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.drawable.Icon
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Фоновое воспроизведение: пока играет трек самого острова (YouTube, Яндекс Музыка, SoundCloud), приложение
 * держит уведомление-плеер и медиасессию. Благодаря этому звук не обрывается при выключенном экране,
 * а кнопки наушников и экрана блокировки управляют плеером. Звук играет страница острова, сервис им только управляет.
 */
class PlaybackService : Service() {
    private var session: MediaSession? = null
    private var wake: PowerManager.WakeLock? = null
    private val main = Handler(Looper.getMainLooper())
    private var foreground = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        inst = this
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Плеер", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
        session = MediaSession(this, "MusicIsland").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() { if (!playing && !waiting) IslandHost.command("toggle") }
                override fun onPause() { if (playing || waiting) IslandHost.command("toggle") }
                override fun onSkipToNext() { IslandHost.command("next") }
                override fun onSkipToPrevious() { IslandHost.command("prev") }
            })
            isActive = true
        }
        render()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            A_TOGGLE -> IslandHost.command("toggle")
            A_NEXT -> IslandHost.command("next")
            A_PREV -> IslandHost.command("prev")
        }
        render()
        if (intent?.action != null && !playing && !waiting) { // команда с виджета, а играть пока нечего: не оставляем пустое уведомление
            stopForeground(STOP_FOREGROUND_REMOVE); foreground = false
            stopSelf()
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        if (inst === this) inst = null
        releaseWake()
        session?.release(); session = null
        super.onDestroy()
    }

    private fun pi(action: String, code: Int) = PendingIntent.getService(
        this, code, Intent(this, PlaybackService::class.java).setAction(action),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun act(icon: Int, title: String, i: PendingIntent) = Notification.Action.Builder(Icon.createWithResource(this, icon), title, i).build()

    /** Приводит сессию, уведомление и блокировки к текущему состоянию. */
    fun render() {
        val s = session ?: return
        s.setMetadata(MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
            .apply { cover?.let { putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, it) } }
            .build())
        val active = playing || waiting
        val state = when {
            playing -> PlaybackState.STATE_PLAYING
            waiting -> PlaybackState.STATE_BUFFERING
            else -> PlaybackState.STATE_PAUSED
        }
        s.setPlaybackState(PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or
                PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS)
            .setState(state, PlaybackState.PLAYBACK_POSITION_UNKNOWN, if (playing) 1f else 0f)
            .build())
        val n = if (!Prefs.mediaNotification(this)) {
            // обычное уведомление без плеера: служба держится в фоне, а остров Xiaomi музыку из него не берёт
            Notification.Builder(this, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_media_play)
                .setContentTitle("Music Island")
                .setContentText(if (active) "Играет музыка" else "")
                .setOngoing(active)
                .setContentIntent(PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
                .build()
        } else Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title.ifEmpty { "Music Island" })
            .setContentText(artist)
            .setLargeIcon(cover)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(active)
            .setContentIntent(PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
            .addAction(act(android.R.drawable.ic_media_previous, "Назад", pi(A_PREV, 1)))
            .addAction(if (active) act(android.R.drawable.ic_media_pause, "Пауза", pi(A_TOGGLE, 2)) else act(android.R.drawable.ic_media_play, "Играть", pi(A_TOGGLE, 2)))
            .addAction(act(android.R.drawable.ic_media_next, "Дальше", pi(A_NEXT, 3)))
            .setStyle(Notification.MediaStyle().setMediaSession(s.sessionToken).setShowActionsInCompactView(0, 1, 2))
            .build()
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK) else startForeground(ID, n)
            foreground = true
        } catch (_: Exception) { // системе не нравится запуск из фона: сессия всё равно работает
            getSystemService(NotificationManager::class.java).notify(ID, n)
        }
        if (playing) holdWake() else releaseWake()
        if (!active && foreground) { stopForeground(STOP_FOREGROUND_DETACH); foreground = false }
        PlayerWidget.refresh(this)
    }

    private fun holdWake() {
        if (wake?.isHeld == true) return
        wake = (getSystemService(Context.POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MusicIsland:play")
            .apply { setReferenceCounted(false); acquire(6 * 3600_000L) }
    }

    private fun releaseWake() { try { if (wake?.isHeld == true) wake?.release() } catch (_: Exception) {}; wake = null }

    companion object {
        private const val CHANNEL = "player"
        private const val ID = 7
        const val A_TOGGLE = "mi.toggle"
        const val A_NEXT = "mi.next"
        const val A_PREV = "mi.prev"
        private var inst: PlaybackService? = null
        private val io = Executors.newSingleThreadExecutor()
        private val mainH = Handler(Looper.getMainLooper())
        @Volatile var playing = false
        @Volatile private var waiting = false
        var title = ""
        var artist = ""
        var cover: Bitmap? = null
        private var coverUrl = ""
        private var app: Context? = null

        /** Состояние страницы острова: что играет сейчас. Для системного плеера (чужие приложения) сервис не нужен. */
        fun update(ctx: Context, t: String, a: String, coverUrl: String, isPlaying: Boolean, isWaiting: Boolean) {
            if (WebSettings.get(ctx).optString("source") == "media" || (t.isEmpty() && a.isEmpty())) { stop(ctx); return }
            app = ctx.applicationContext
            title = t; artist = a; playing = isPlaying; waiting = isWaiting
            if (coverUrl != this.coverUrl) { this.coverUrl = coverUrl; cover = null; loadCover(coverUrl) }
            val s = inst
            if (s != null) s.render()
            else {
                if (isPlaying || isWaiting) try { ctx.startForegroundService(Intent(ctx, PlaybackService::class.java)) } catch (_: Exception) {}
                PlayerWidget.refresh(ctx)
            }
        }

        fun refresh() { mainH.post { inst?.render() } }

        fun stop(ctx: Context) {
            playing = false; waiting = false; title = ""; artist = ""; cover = null; coverUrl = ""
            if (inst != null) ctx.stopService(Intent(ctx, PlaybackService::class.java))
            PlayerWidget.refresh(ctx)
        }

        private fun loadCover(url: String) {
            if (!url.startsWith("https://")) return
            io.execute {
                val bmp = try {
                    val c = URL(url).openConnection() as HttpURLConnection
                    c.connectTimeout = 6000; c.readTimeout = 6000
                    try { c.inputStream.use { BitmapFactory.decodeStream(it) } } finally { c.disconnect() }
                } catch (_: Exception) { null }
                if (bmp != null) mainH.post { if (url == coverUrl) { cover = bmp; inst?.render() ?: app?.let { PlayerWidget.refresh(it) } } }
            }
        }
    }
}
