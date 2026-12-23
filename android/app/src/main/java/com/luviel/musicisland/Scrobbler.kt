package com.luviel.musicisland

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.util.concurrent.Executors

/**
 * Скробблинг в Last.fm: песня засчитывается, когда прослушана половина (или 4 минуты), если она длиннее 30 секунд.
 * Ключ API и секрет пользователь создаёт у себя на last.fm/api/account/create, сессия хранится в Keystore, как и токены площадок.
 * Если сети нет, прослушанное ждёт в очереди и уходит позже.
 */
object Scrobbler {
    private const val API = "https://ws.audioscrobbler.com/2.0/"
    private const val SECRET = "lastfm" // имя в Secrets: JSON {key, secret, session, user}
    private const val QUEUE = "scrobble_queue"
    private val io = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private val feeds = HashMap<String, Feed>()
    private var app: Context? = null
    private var ticking = false

    private class Feed {
        var id = ""
        var title = ""
        var artist = ""
        var dur = 0 // секунд
        var playing = false
        var started = 0L // unix-время начала
        var acc = 0L // сколько реально проиграно, мс
        var last = 0L
        var done = false
    }

    /** Данные подключения, если оно настроено. */
    private fun conf(ctx: Context): JSONObject? =
        Secrets.get(ctx, SECRET)?.let { try { JSONObject(it) } catch (_: Exception) { null } }?.takeIf { it.optString("session").isNotEmpty() }

    fun user(ctx: Context): String? = conf(ctx)?.optString("user")?.ifEmpty { null }

    fun logout(ctx: Context) { Secrets.put(ctx, SECRET, null); Prefs.of(ctx).edit().remove(QUEUE).apply() }

    /** Вход по логину и паролю (пароль нигде не хранится). Вызывать не из главного потока. */
    fun login(ctx: Context, key: String, secret: String, user: String, pass: String): String? {
        val r = call(key, secret, null, "auth.getMobileSession", mapOf("username" to user, "password" to pass))
            ?: return "Нет связи с Last.fm"
        r.optJSONObject("session")?.let { s ->
            Secrets.put(ctx, SECRET, JSONObject().put("key", key).put("secret", secret).put("session", s.optString("key")).put("user", s.optString("name")).toString())
            return null
        }
        return r.optString("message").ifEmpty { "Не удалось войти" }
    }

    /** Состояние плеера: вызывается каждый раз, когда меняется трек, пауза или длительность. [source] — откуда сведения (остров или чужой плеер). */
    fun feed(ctx: Context, source: String, title: String, artist: String, durSec: Int, playing: Boolean) {
        main.post {
            app = ctx.applicationContext
            if (conf(ctx) == null) return@post
            val f = feeds.getOrPut(source) { Feed() }
            tick(f)
            if (title.isEmpty() && artist.isEmpty()) { f.id = ""; f.playing = false; return@post }
            val id = "$title|$artist"
            if (id != f.id) {
                f.id = id; f.title = title; f.artist = artist; f.dur = durSec; f.acc = 0; f.done = false
                f.started = System.currentTimeMillis() / 1000
                if (playing) nowPlaying(ctx, f)
            } else if (durSec > 0) f.dur = durSec
            if (playing && !f.playing && f.acc == 0L) nowPlaying(ctx, f)
            f.playing = playing
            f.last = SystemClock.elapsedRealtime()
            check(ctx, f)
            if (!ticking) { ticking = true; main.postDelayed(ticker, 10_000) }
        }
    }

    private val ticker = object : Runnable {
        override fun run() {
            val ctx = app
            if (ctx == null) { ticking = false; return }
            for (f in feeds.values) { tick(f); check(ctx, f) }
            if (feeds.values.any { it.playing }) main.postDelayed(this, 10_000) else ticking = false
            flush(ctx)
        }
    }

    private fun tick(f: Feed) {
        val n = SystemClock.elapsedRealtime()
        if (f.playing && f.last > 0) f.acc += n - f.last
        f.last = n
    }

    private fun check(ctx: Context, f: Feed) {
        if (f.done || f.id.isEmpty() || f.dur < 30) return
        if (f.acc >= minOf(f.dur * 500L, 240_000L)) {
            f.done = true
            enqueue(ctx, f.artist, f.title, f.started, f.dur)
            flush(ctx)
        }
    }

    private fun nowPlaying(ctx: Context, f: Feed) {
        val c = conf(ctx) ?: return
        val p = mutableMapOf("artist" to f.artist, "track" to f.title, "sk" to c.optString("session"))
        if (f.dur > 0) p["duration"] = f.dur.toString()
        io.execute { call(c.optString("key"), c.optString("secret"), c.optString("session"), "track.updateNowPlaying", p) }
    }

    // ---------- очередь отправки ----------

    private val lock = Any()

    private fun enqueue(ctx: Context, artist: String, title: String, ts: Long, dur: Int) {
        synchronized(lock) {
            val q = try { JSONArray(Prefs.of(ctx).getString(QUEUE, "[]")) } catch (_: Exception) { JSONArray() }
            q.put(JSONObject().put("a", artist).put("t", title).put("ts", ts).put("d", dur))
            val keep = JSONArray()
            for (i in maxOf(0, q.length() - 200) until q.length()) keep.put(q.get(i))
            Prefs.of(ctx).edit().putString(QUEUE, keep.toString()).apply()
        }
    }

    private fun flush(ctx: Context) {
        val c = conf(ctx) ?: return
        io.execute {
            val batch: JSONArray = synchronized(lock) { try { JSONArray(Prefs.of(ctx).getString(QUEUE, "[]")) } catch (_: Exception) { JSONArray() } }
            if (batch.length() == 0) return@execute
            val n = minOf(batch.length(), 50)
            val p = mutableMapOf("sk" to c.optString("session"))
            for (i in 0 until n) {
                val o = batch.getJSONObject(i)
                p["artist[$i]"] = o.optString("a"); p["track[$i]"] = o.optString("t"); p["timestamp[$i]"] = o.optLong("ts").toString()
                if (o.optInt("d") > 0) p["duration[$i]"] = o.optInt("d").toString()
            }
            val r = call(c.optString("key"), c.optString("secret"), c.optString("session"), "track.scrobble", p)
            // ответ получен (даже с отказом по одной записи): убираем отправленное, иначе очередь застрянет на плохой записи
            if (r != null && (!r.has("error") || r.optInt("error") == 6)) synchronized(lock) {
                val cur = try { JSONArray(Prefs.of(ctx).getString(QUEUE, "[]")) } catch (_: Exception) { JSONArray() }
                val rest = JSONArray()
                for (i in n until cur.length()) rest.put(cur.get(i))
                Prefs.of(ctx).edit().putString(QUEUE, rest.toString()).apply()
            }
        }
    }

    // ---------- запросы ----------

    private fun md5(s: String) = MessageDigest.getInstance("MD5").digest(s.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }

    private fun call(key: String, secret: String, sk: String?, method: String, params: Map<String, String>): JSONObject? {
        val all = HashMap(params)
        all["method"] = method; all["api_key"] = key
        if (sk != null) all["sk"] = sk
        val sig = md5(all.toSortedMap().entries.joinToString("") { it.key + it.value } + secret)
        val body = (all + ("api_sig" to sig) + ("format" to "json")).entries.joinToString("&") { enc(it.key) + "=" + enc(it.value) }
        return try {
            val c = URL(API).openConnection() as HttpURLConnection
            c.requestMethod = "POST"; c.doOutput = true; c.connectTimeout = 8000; c.readTimeout = 10000
            c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
            try {
                c.outputStream.use { it.write(body.toByteArray()) }
                val st = if (c.responseCode in 200..299) c.inputStream else c.errorStream
                JSONObject(st?.bufferedReader()?.use { it.readText() } ?: "{}")
            } finally { c.disconnect() }
        } catch (e: Exception) { Dbg.log("lastfm $method: $e"); null }
    }

    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")
}
