package com.luviel.musicisland

import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Тексты песен из открытой базы LRCLIB (https://lrclib.net), без ключей и аккаунтов.
 * Наружу уходят только название, исполнитель, альбом и длительность трека.
 */
object Lyrics {
    class Line(val t: Long, val s: String)
    class Result(val lines: List<Line>, val synced: Boolean)

    private const val API = "https://lrclib.net/api"
    private const val UA = "MusicIsland-Android (https://github.com/luviel19/Music_Island)"
    private val EMPTY = Result(emptyList(), false)
    private val main = Handler(Looper.getMainLooper())
    private val pool = Executors.newSingleThreadExecutor()
    private val cache = object : LinkedHashMap<String, Result>(32, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Result>?) = size > 50
    }

    /** Колбэк вызывается в главном потоке: либо результат, либо текст ошибки. */
    fun load(key: String, title: String, artist: String, album: String, durMs: Long, cb: (Result?, String?) -> Unit) {
        synchronized(cache) { cache[key] }?.let { cb(it, null); return }
        pool.execute {
            var res: Result? = null
            var err: String? = null
            var attempt = 0
            while (true) {
                try {
                    res = find(title, artist, album, durMs)
                    break
                } catch (e: IOException) {
                    if (attempt++ >= 2) {
                        err = if (e.message?.contains("HTTP 5") == true) "сервис текстов временно недоступен" else "нет сети"
                        break
                    }
                    try { Thread.sleep(1200L * attempt) } catch (_: InterruptedException) { break }
                }
            }
            if (res != null) synchronized(cache) { cache[key] = res }
            main.post { cb(res, err) }
        }
    }

    fun parseLrc(text: String): List<Line> {
        val stamp = Regex("""\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?]""")
        val out = ArrayList<Line>()
        for (raw in text.split(Regex("\r?\n"))) {
            val stamps = stamp.findAll(raw).toList()
            if (stamps.isEmpty()) continue
            val s = raw.replace(Regex("""\[[^\]]*]"""), "").trim()
            for (m in stamps) {
                val frac = m.groupValues[3].padEnd(3, '0').take(3).ifEmpty { "0" }.toLong()
                out.add(Line(m.groupValues[1].toLong() * 60000 + m.groupValues[2].toLong() * 1000 + frac, s))
            }
        }
        return out.sortedBy { it.t }
    }

    /** «Песня (feat. X) - Remastered 2011» -> «Песня»: у сервисов названия оформлены по-разному. */
    fun cleanTitle(title: String): String =
        title.replace(Regex("""[(\[][^)\]]*[)\]]"""), " ")
            .replace(Regex("""\s+[-–—]\s+.*$"""), " ")
            .replace(Regex("""\s+"""), " ").trim()

    private fun JSONObject.str(k: String) = if (isNull(k)) "" else optString(k, "")

    private fun pick(list: List<JSONObject>, durSec: Int): JSONObject? {
        val ok = list.filter { it.str("syncedLyrics").isNotEmpty() || it.str("plainLyrics").isNotEmpty() }
        fun near(x: JSONObject) = if (durSec > 0 && x.optDouble("duration", 0.0) > 0) abs(x.optDouble("duration") - durSec) else 0.0
        val good = ok.filter { durSec == 0 || x0(it) == 0.0 || near(it) <= 6 }
        return good.sortedWith(compareByDescending<JSONObject> { it.str("syncedLyrics").isNotEmpty() }.thenBy { near(it) }).firstOrNull()
    }

    private fun x0(o: JSONObject) = o.optDouble("duration", 0.0)

    private fun shape(hit: JSONObject): Result {
        val synced = hit.str("syncedLyrics").takeIf { it.isNotEmpty() }?.let { parseLrc(it) } ?: emptyList()
        if (synced.isNotEmpty()) return Result(synced, true)
        return Result(hit.str("plainLyrics").split(Regex("\r?\n")).map { Line(-1, it.trim()) }, false)
    }

    private fun q(vararg p: Pair<String, String>) =
        p.filter { it.second.isNotEmpty() }.joinToString("&") { "${it.first}=${URLEncoder.encode(it.second, "UTF-8")}" }

    private fun find(title: String, artist: String, album: String, durMs: Long): Result {
        if (title.isBlank()) return EMPTY
        val t = title.take(200)
        val a = artist.take(200)
        val durSec = if (durMs > 0) (durMs / 1000.0).roundToInt() else 0
        var exact: JSONObject? = null
        try {
            exact = getJson("$API/get?" + q("track_name" to t, "artist_name" to a, "album_name" to album.take(200), "duration" to if (durSec > 0) durSec.toString() else "")) as? JSONObject
        } catch (_: IOException) { /* сервис занят: пробуем поиск */ }
        pick(listOfNotNull(exact), durSec)?.let { return shape(it) }

        val clean = cleanTitle(t).ifEmpty { t }
        for (query in listOf(q("track_name" to clean, "artist_name" to a), q("q" to "$a $clean".trim()))) {
            val arr = getJson("$API/search?$query") as? JSONArray ?: continue
            val items = (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }
            pick(items, durSec)?.let { return shape(it) }
        }
        return EMPTY
    }

    /** null при 404; IOException при сетевых ошибках и 5xx. */
    private fun getJson(url: String): Any? {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 8000
            c.readTimeout = 8000
            c.setRequestProperty("User-Agent", UA)
            val code = c.responseCode
            if (code == 404) return null
            if (code >= 500) throw IOException("HTTP $code")
            if (code !in 200..299) return null
            val body = c.inputStream.bufferedReader().use { it.readText() }
            return if (body.trimStart().startsWith("[")) JSONArray(body) else JSONObject(body)
        } finally {
            c.disconnect()
        }
    }
}
