package com.luviel.musicisland

import android.content.Context
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.SystemClock

/** Тестовая медиасессия: позволяет проверить остров и разрешения без настоящего плеера. */
object DemoSession {
    private var session: MediaSession? = null
    private var playing = true
    private var pos = 0L
    private var at = 0L

    private fun publish() {
        val s = session ?: return
        val now = SystemClock.elapsedRealtime()
        if (playing) pos += now - at
        at = now
        val actions = PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or
            PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS or PlaybackState.ACTION_SEEK_TO
        s.setPlaybackState(
            PlaybackState.Builder().setActions(actions)
                .setState(if (playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED, pos, 1f, now).build()
        )
    }

    fun start(ctx: Context) {
        stop()
        val s = MediaSession(ctx.applicationContext, "MusicIslandDemo")
        s.setCallback(object : MediaSession.Callback() {
            override fun onPlay() { publish(); playing = true; at = SystemClock.elapsedRealtime(); publish() }
            override fun onPause() { publish(); playing = false; publish() }
            override fun onSeekTo(p: Long) { pos = p; at = SystemClock.elapsedRealtime(); publish() }
        })
        s.setMetadata(
            MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, "Bohemian Rhapsody")
                .putString(MediaMetadata.METADATA_KEY_ARTIST, "Queen")
                .putString(MediaMetadata.METADATA_KEY_ALBUM, "A Night at the Opera")
                .putLong(MediaMetadata.METADATA_KEY_DURATION, 355_000L)
                .build()
        )
        session = s
        playing = true; pos = 30_000L; at = SystemClock.elapsedRealtime()
        s.isActive = true
        publish()
    }

    fun stop() {
        session?.release()
        session = null
    }
}
