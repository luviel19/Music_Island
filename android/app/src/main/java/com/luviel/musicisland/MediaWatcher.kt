package com.luviel.musicisland

import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors

/**
 * Следит за активными медиасессиями системы (Spotify, Яндекс Музыка, YouTube Music, SoundCloud и т. д.).
 * Всё работает в главном потоке. Аккаунты сервисов не нужны: читается то, что плеер сам отдаёт системе.
 */
object MediaWatcher {
    class Info(
        val id: String,
        val title: String,
        val artist: String,
        val album: String,
        val durationMs: Long,
        val cover: Bitmap?,
    )

    var info: Info? = null
        private set
    var playing = false
        private set
    var controller: MediaController? = null
        private set

    private var posBase = 0L
    private var posTime = 0L
    private var speed = 1f
    private val listeners = CopyOnWriteArrayList<() -> Unit>()
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    private var started = false
    private var msm: MediaSessionManager? = null
    private var component: ComponentName? = null
    private var coverUri = ""

    private val sessionsListener = MediaSessionManager.OnActiveSessionsChangedListener { refresh(it ?: emptyList()) }

    private val callback = object : MediaController.Callback() {
        override fun onMetadataChanged(metadata: MediaMetadata?) { readMeta(); fire() }
        override fun onPlaybackStateChanged(state: PlaybackState?) { readState(); fire() }
        override fun onSessionDestroyed() { msm?.let { m -> component?.let { refresh(safeSessions(m, it)) } } }
    }

    fun addListener(l: () -> Unit) { listeners.add(l) }
    fun removeListener(l: () -> Unit) { listeners.remove(l) }
    private fun fire() { listeners.forEach { it() } }

    fun start(ctx: Context) {
        if (started) return
        val m = ctx.getSystemService(Context.MEDIA_SESSION_SERVICE) as MediaSessionManager
        val cn = ComponentName(ctx, MediaListener::class.java)
        try {
            m.addOnActiveSessionsChangedListener(sessionsListener, cn)
            msm = m
            component = cn
            started = true
            refresh(m.getActiveSessions(cn))
        } catch (_: SecurityException) {
            // доступа к уведомлениям нет: попробуем снова, когда сервис подключится
        }
    }

    fun stop() {
        if (!started) return
        try { msm?.removeOnActiveSessionsChangedListener(sessionsListener) } catch (_: Exception) {}
        controller?.unregisterCallback(callback)
        controller = null
        info = null
        started = false
        fire()
    }

    private fun safeSessions(m: MediaSessionManager, cn: ComponentName): List<MediaController> =
        try { m.getActiveSessions(cn) } catch (_: SecurityException) { emptyList() }

    private fun refresh(all: List<MediaController>) {
        val list = all.filter { it.packageName != MediaListener.app?.packageName } // свою же сессию (фоновый плеер острова) не показываем
        val chosen = list.firstOrNull { it.playbackState?.state == PlaybackState.STATE_PLAYING }
            ?: list.firstOrNull { it.sessionToken == controller?.sessionToken }
            ?: list.firstOrNull()
        if (chosen?.sessionToken != controller?.sessionToken) {
            controller?.unregisterCallback(callback)
            controller = chosen
            chosen?.registerCallback(callback, main)
        }
        readMeta()
        readState()
        fire()
    }

    private fun readMeta() {
        val c = controller
        val md = c?.metadata
        if (c == null || md == null) { info = null; return }
        val title = md.getString(MediaMetadata.METADATA_KEY_TITLE) ?: md.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE) ?: ""
        val artist = md.getString(MediaMetadata.METADATA_KEY_ARTIST) ?: md.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)
            ?: md.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE) ?: ""
        val album = md.getString(MediaMetadata.METADATA_KEY_ALBUM) ?: ""
        val dur = md.getLong(MediaMetadata.METADATA_KEY_DURATION)
        val bmp = md.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART) ?: md.getBitmap(MediaMetadata.METADATA_KEY_ART)
            ?: md.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
        if (title.isEmpty() && artist.isEmpty()) { info = null; return }
        val id = "${c.packageName}|$title|$artist|$dur"
        val keep = info?.takeIf { it.id == id }?.cover
        info = Info(id, title, artist, album, dur, bmp ?: keep)
        if (bmp == null && keep == null) {
            val uri = md.getString(MediaMetadata.METADATA_KEY_ALBUM_ART_URI) ?: md.getString(MediaMetadata.METADATA_KEY_ART_URI)
            if (!uri.isNullOrEmpty()) loadCover(id, uri)
        }
    }

    private fun readState() {
        val st = controller?.playbackState
        playing = st?.state == PlaybackState.STATE_PLAYING || st?.state == PlaybackState.STATE_BUFFERING
        posBase = st?.position ?: 0L
        posTime = st?.lastPositionUpdateTime ?: SystemClock.elapsedRealtime()
        speed = st?.playbackSpeed ?: 1f
    }

    /** Обложка, которую плеер отдаёт ссылкой (content:// или https://), а не картинкой. */
    private fun loadCover(id: String, uri: String) {
        if (uri == coverUri) return
        coverUri = uri
        val ctxApp = MediaListener.app ?: return
        io.execute {
            val bmp = try {
                val u = Uri.parse(uri)
                when (u.scheme) {
                    "content", "file" -> ctxApp.contentResolver.openInputStream(u)?.use { BitmapFactory.decodeStream(it) }
                    "http", "https" -> {
                        val c = URL(uri).openConnection() as HttpURLConnection
                        c.connectTimeout = 6000; c.readTimeout = 6000
                        try { c.inputStream.use { BitmapFactory.decodeStream(it) } } finally { c.disconnect() }
                    }
                    else -> null
                }
            } catch (_: Exception) { null }
            if (bmp != null) main.post {
                val cur = info
                if (cur != null && cur.id == id) { info = Info(cur.id, cur.title, cur.artist, cur.album, cur.durationMs, bmp); fire() }
            }
        }
    }

    /** Текущая позиция, мс (учитывает время, прошедшее с последнего обновления состояния). */
    fun position(): Long {
        var p = posBase
        if (playing) p += ((SystemClock.elapsedRealtime() - posTime) * speed).toLong()
        val d = info?.durationMs ?: 0L
        if (d > 0) p = p.coerceAtMost(d)
        return p.coerceAtLeast(0)
    }

    fun pause() { controller?.transportControls?.pause() }
    fun toggle() { val c = controller ?: return; if (playing) c.transportControls.pause() else c.transportControls.play() }
    fun next() { controller?.transportControls?.skipToNext() }
    fun prev() { controller?.transportControls?.skipToPrevious() }
    fun seek(ms: Long) {
        controller?.transportControls?.seekTo(ms)
        posBase = ms; posTime = SystemClock.elapsedRealtime()
    }
}
