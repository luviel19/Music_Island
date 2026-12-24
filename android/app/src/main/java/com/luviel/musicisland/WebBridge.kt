package com.luviel.musicisland

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.net.Uri
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL

/** Настройки острова, те же ключи, что в десктопной версии (src/app.js ждёт именно их). */
object WebSettings {
    private const val SOURCES = "ym sc yt media" // Spotify и Звук в Android-версию пока не перенесены
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("web", Context.MODE_PRIVATE)

    private fun defaults() = JSONObject()
        .put("alwaysOnTop", true).put("hoverExpand", true).put("lockPosition", true)
        .put("backdrop", "cover").put("miniLyrics", false).put("doubleClick","like").put("previewNext",true).put("pulse",true).put("motion",true)
        .put("source", "media").put("mode", "").put("shuffle", false)
        .put("eq", JSONObject.NULL).put("tune", JSONObject())

    fun get(ctx: Context): JSONObject {
        val d = defaults()
        try {
            val saved = JSONObject(prefs(ctx).getString("s", "{}")!!)
            for (k in d.keys()) if (saved.has(k)) d.put(k, saved.get(k))
            if (d.optString("source") !in SOURCES.split(' ')) d.put("source", "media") // сохранён неподдерживаемый источник
        } catch (_: Exception) {}
        return d
    }

    /** Принимает только известные ключи с правильными типами. */
    fun patch(ctx: Context, p: JSONObject): JSONObject {
        val s = get(ctx)
        for (k in listOf("alwaysOnTop", "hoverExpand", "lockPosition", "shuffle","miniLyrics","previewNext","motion","pulse")) if (p.opt(k) is Boolean) s.put(k, p.get(k))
        (p.opt("backdrop") as? String)?.takeIf { it in listOf("cover","colors","graphite","black") }?.let { s.put("backdrop", it) }
        (p.opt("source") as? String)?.takeIf { it in SOURCES.split(' ') }?.let { s.put("source", it) }
        (p.opt("mode") as? String)?.takeIf { it.length <= 32 }?.let { s.put("mode", it) }
        if (p.opt("eq") is JSONObject) s.put("eq", p.get("eq"))
        if (p.opt("tune") is JSONObject) s.put("tune", p.get("tune"))
        prefs(ctx).edit().putString("s", s.toString()).apply()
        return s
    }
}

/**
 * Каналы, которые на ПК обслуживает main.js. Ответ интерфейсу: {ok, data} или {ok:false, error}.
 * Площадки (ym, sc, yt, sp, zv) переносятся по одной; пока канал не реализован, интерфейс получает понятную ошибку.
 */
class WebBridge(private val ctx: Context) {
    private val relay = ConnectTransport()
    fun close() = relay.close()
    @Volatile private var latestUpdate: JSONObject? = null
    private val coverCache = HashMap<String, String>()

    fun invoke(name: String, args: JSONArray, done: (String) -> Unit) {
        fun ok(data: Any?) = done(JSONObject().put("ok", true).put("data", data ?: JSONObject.NULL).toString())
        fun fail(msg: String) = done(JSONObject().put("ok", false).put("error", msg).toString())
        try {
            when (name) {
                "studio:discordAvailable" -> ok(BuildConfig.DISCORD_SDK)
                "studio:discordStatus" -> ok(DiscordBridge.status)
                "studio:presence" -> ok(DiscordBridge.update(args.optJSONObject(0)))
                "studio:roomCode" -> {
                    val code = args.getString(0)
                    require(code.matches(Regex("[0-9]{6}")))
                    val clipboard = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                    clipboard.setPrimaryClip(android.content.ClipData.newPlainText("Music Island", code))
                    ok(true)
                }
                "studio:relay" -> {
                    val id = args.getInt(0)
                    val op = args.getString(1)
                    if (op == "cancel") {
                        relay.cancel(id)
                        ok(true)
                    } else {
                        relay.send(id, op, args.optString(2), args.getString(3)) { reply ->
                            ok(JSONObject().put("status", reply.status).put("body", reply.body)
                                .put("failure", reply.failure).put("unsent", reply.unsent))
                        }
                    }
                }
                "studio:account" -> when(args.optString(0)){
                    "read" -> ok(Secrets.get(ctx,"cloudConnect"))
                    "save" -> {
                        val value=args.getString(1)
                        require(Regex("[a-f0-9]{64}").matches(value))
                        Secrets.put(ctx,"cloudConnect",value)
                        ok(Secrets.get(ctx,"cloudConnect")==value)
                    }
                    "clear" -> {Secrets.put(ctx,"cloudConnect",null); ok(true)}
                    "invite" -> {
                        val prefs=Prefs.of(ctx)
                        val code=prefs.getString("invite",null)
                        if(code!=null)prefs.edit().remove("invite").apply()
                        ok(if(prefs.getLong("inviteUntil",0)>System.currentTimeMillis())code else null)
                    }
                    else -> fail("Неизвестный запрос")
                }
                "studio:remote" -> Thread { try{ok(Connect.send(ctx,args.getJSONObject(0)))}catch(e:Exception){fail("Нет связи с ПК")} }.start()
                "studio:share" -> Thread { try{Connect.share(ctx,args.getString(0));ok(true)}catch(e:Exception){fail("Не удалось отправить карточку")} }.start()
                "settings:get" -> ok(WebSettings.get(ctx))
                "settings:set" -> ok(WebSettings.patch(ctx, args.optJSONObject(0) ?: JSONObject()))
                "update:get" -> ok(latestUpdate)
                "update:check" -> Thread { ok(checkUpdate()) }.start()
                "update:open" -> {
                    val url = latestUpdate?.getString("url")
                    if (url != null) openExternal(url)
                    ok(url != null)
                }
                "open:external" -> { openExternal(args.optString(0)); ok(true) }
                "lyrics:get" -> lyrics(args.optJSONObject(0) ?: JSONObject(), ::ok, ::fail)
                "media:start" -> { MediaWatcher.start(ctx); ok(true) }
                "media:stop" -> ok(true)
                "media:state" -> ok(mediaState(args.optString(0)))
                "media:cmd" -> { mediaCmd(args.optJSONObject(0) ?: JSONObject()); ok(true) }
                "clip:read" -> ok(clipboard())
                "ym:login" -> android.os.Handler(android.os.Looper.getMainLooper()).post {
                    IslandHost.suspend(true)
                    LoginActivity.start(ctx, "ym") { token ->
                        IslandHost.suspend(false)
                        if (token != null) Secrets.put(ctx, "ym", token)
                        ok(token != null)
                    }
                }
                "sc:login" -> android.os.Handler(android.os.Looper.getMainLooper()).post {
                    IslandHost.suspend(true)
                    LoginActivity.start(ctx, "sc") { token ->
                        IslandHost.suspend(false)
                        if (token != null) Secrets.put(ctx, "sc", token)
                        ok(token != null)
                    }
                }
                "sc:captcha" -> {
                    val link = args.optString(0)
                    val h = Uri.parse(link).host ?: ""
                    if (Uri.parse(link).scheme != "https" || !(h == "captcha-delivery.com" || h.endsWith(".captcha-delivery.com"))) ok(false)
                    else android.os.Handler(android.os.Looper.getMainLooper()).post {
                        IslandHost.suspend(true)
                        CaptchaActivity.start(ctx, link) { good -> IslandHost.suspend(false); ok(good) }
                    }
                }
                "sc:fetch" -> scFetch(args.optJSONObject(0) ?: JSONObject(), ::ok, ::fail)
                "secret:has" -> ok(Secrets.get(ctx, secretName(args.optString(0))) != null)
                "secret:set" -> { Secrets.put(ctx, secretName(args.optString(0)), args.optString(1)); ok(true) }
                "secret:clear" -> { Secrets.put(ctx, secretName(args.optString(0)), null); ok(true) }
                "crypto:md5" -> ok(java.security.MessageDigest.getInstance("MD5").digest(args.optString(0).toByteArray())
                    .joinToString("") { "%02x".format(it) })
                "net:fetch" -> Thread {
                    try { ok(netFetch(args.optJSONObject(0) ?: JSONObject())) } catch (e: Exception) { fail(e.message ?: "сеть недоступна") }
                }.start()
                else -> fail("Эта площадка пока не поддерживается в Android-версии")
            }
        } catch (e: Exception) {
            fail(e.message ?: "ошибка")
        }
    }

    @Synchronized
    private fun checkUpdate(): JSONObject? {
        return try {
            val current = ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: return null
            val connection = URL("https://api.github.com/repos/luviel19/Music_Island/releases/latest")
                .openConnection() as HttpURLConnection
            val release = try {
                connection.connectTimeout = 8000
                connection.readTimeout = 8000
                connection.setRequestProperty("Accept", "application/vnd.github+json")
                connection.setRequestProperty("User-Agent", "Music-Island-Android")
                if (connection.responseCode != HttpURLConnection.HTTP_OK) return null
                JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
            } finally {
                connection.disconnect()
            }

            val tag = release.optString("tag_name")
            val version = tag.removePrefix("v")
            if (release.optBoolean("draft") || release.optBoolean("prerelease") ||
                !isNewerVersion(version, current) || latestUpdate?.optString("version") == version) return null

            val assets = release.optJSONArray("assets") ?: return null
            val apkName = "Music-Island-Android-$version.apk"
            if ((0 until assets.length()).none { index ->
                    val asset = assets.optJSONObject(index)
                    asset?.optString("name") == apkName && asset.optString("state") == "uploaded"
                }) return null

            JSONObject()
                .put("version", version)
                .put("current", current)
                .put("url", "https://github.com/luviel19/Music_Island/releases/tag/$tag")
                .also { latestUpdate = it }
        } catch (_: Exception) {
            null
        }
    }

    private fun isNewerVersion(version: String, current: String): Boolean {
        if (!Regex("[0-9]+(\\.[0-9]+)*").matches(version)) return false
        val candidate = version.split('.').map { it.toIntOrNull() ?: return false }
        val installed = current.split('.').map { it.toIntOrNull() ?: return false }
        for (i in 0 until maxOf(candidate.size, installed.size)) {
            val a = candidate.getOrElse(i) { 0 }
            val b = installed.getOrElse(i) { 0 }
            if (a != b) return a > b
        }
        return false
    }

    private fun scFetch(r: JSONObject, ok: (Any?) -> Unit, fail: (String) -> Unit) {
        val u = Uri.parse(r.optString("url"))
        val h = u.host ?: ""
        if (u.scheme != "https" || !(h == "soundcloud.com" || h == "api-v2.soundcloud.com")) { fail("адрес не разрешён"); return }
        val method = if (r.optString("method") == "GET" || r.optString("method").isEmpty()) "GET" else r.optString("method").uppercase()
        if (method !in listOf("GET", "PUT", "DELETE", "POST")) { fail("метод не разрешён"); return }
        ScPage.fetch(ctx, u.toString(), method, r.optJSONObject("headers") ?: JSONObject(), r.optBoolean("auth")) { ok(it) }
    }

    private fun clipboard(): String {
        val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
        return cm.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(ctx)?.toString() ?: ""
    }

    /** Запрос от имени интерфейса: только к адресам площадок, ответ целиком текстом (до 5 МБ). */
    private fun netFetch(r: JSONObject): JSONObject {
        val u = Uri.parse(r.optString("url"))
        val host = u.host ?: ""
        if (u.scheme != "https" || !(host in NET_HOSTS || NET_SUFFIX.any { host.endsWith(it) })) throw IllegalArgumentException("адрес не разрешён")
        val c = java.net.URL(u.toString()).openConnection() as java.net.HttpURLConnection
        try {
            c.requestMethod = if (r.optString("method") == "POST") "POST" else "GET"
            c.connectTimeout = 15000; c.readTimeout = 20000
            val h = r.optJSONObject("headers") ?: JSONObject()
            for (k in h.keys()) c.setRequestProperty(k, h.optString(k))
            // токен подставляет приложение, интерфейс его не получает
            r.optString("auth").takeIf { it.isNotEmpty() }?.let { name ->
                val t = Secrets.get(ctx, secretName(name)) ?: return JSONObject().put("status", 401).put("text", "")
                c.setRequestProperty("Authorization", "OAuth $t")
            }
            val body = r.optString("body", "")
            if (c.requestMethod == "POST" && body.isNotEmpty()) {
                c.doOutput = true
                c.outputStream.use { it.write(body.toByteArray()) }
            }
            val code = c.responseCode
            val stream = if (code in 200..399) c.inputStream else c.errorStream
            val bytes = stream?.use { it.readBytes() } ?: ByteArray(0)
            if (bytes.size > 5_000_000) throw IllegalStateException("ответ слишком большой")
            return JSONObject().put("status", code).put("text", String(bytes, Charsets.UTF_8))
        } finally { c.disconnect() }
    }

    private fun openExternal(url: String) {
        val u = Uri.parse(url)
        if (u.scheme != "https") return
        ctx.startActivity(Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    private fun lyrics(t: JSONObject, ok: (Any?) -> Unit, fail: (String) -> Unit) {
        val title = t.optString("title"); val artist = t.optString("artist"); val album = t.optString("album")
        val dur = t.optLong("durationMs")
        Lyrics.load("$artist|$title|${dur / 1000}", title, artist, album, dur) { res, err ->
            if (res == null) { fail(err ?: "текст не найден"); return@load }
            val lines = JSONArray()
            res.lines.forEach { lines.put(JSONObject().put("t", if (res.synced) it.t else JSONObject.NULL).put("s", it.s)) }
            ok(JSONObject().put("lines", lines).put("synced", res.synced))
        }
    }

    // ---------- системный плеер ----------

    private fun mediaState(knownArtwork: String): JSONObject {
        val i = MediaWatcher.info
        val c = MediaWatcher.controller
        if (i == null || c == null) return JSONObject().put("ready", true).put("active", false)
        val pkg = c.packageName
        val (name, icon) = appInfo(pkg)
        val artwork = "$pkg|${i.id}|${i.cover?.hashCode()}"
        return JSONObject().put("ready", true).put("active", true).put("playing", MediaWatcher.playing)
            .put("app", pkg).put("appName", name).put("artwork", artwork)
            .apply {
                if (knownArtwork != artwork) put("cover", cover(i).ifEmpty { icon })
            }
            .put("title", i.title).put("artist", i.artist).put("album", i.album)
            .put("durMs", i.durationMs).put("posMs", MediaWatcher.position())
    }

    private fun cover(i: MediaWatcher.Info): String {
        val bmp = i.cover ?: return ""
        return coverCache.getOrPut(i.id + bmp.hashCode()) {
            if (coverCache.size > 8) coverCache.clear()
            dataUrl(bmp, 360)
        }
    }

    private val appCache = HashMap<String, Pair<String, String>>()
    private fun appInfo(pkg: String): Pair<String, String> = appCache.getOrPut(pkg) {
        try {
            val pm = ctx.packageManager
            val info = pm.getApplicationInfo(pkg, 0)
            val d = pm.getApplicationIcon(info)
            val bmp = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888)
            d.setBounds(0, 0, 96, 96); d.draw(Canvas(bmp))
            pm.getApplicationLabel(info).toString() to dataUrl(bmp, 96)
        } catch (_: Exception) { pkg to "" }
    }

    private fun dataUrl(bmp: Bitmap, max: Int): String {
        val s = max.toFloat() / maxOf(bmp.width, bmp.height)
        val b = if (s < 1f) Bitmap.createScaledBitmap(bmp, (bmp.width * s).toInt().coerceAtLeast(1), (bmp.height * s).toInt().coerceAtLeast(1), true) else bmp
        val out = ByteArrayOutputStream()
        val png = b.hasAlpha() && max <= 96
        b.compress(if (png) Bitmap.CompressFormat.PNG else Bitmap.CompressFormat.JPEG, 85, out)
        return "data:image/${if (png) "png" else "jpeg"};base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }

    private fun mediaCmd(c: JSONObject) {
        when (c.optString("type")) {
            "pause" -> MediaWatcher.pause()
            "toggle" -> MediaWatcher.toggle()
            "next" -> MediaWatcher.next()
            "prev" -> MediaWatcher.prev()
            "seek" -> MediaWatcher.seek(c.optLong("value"))
        }
    }

    companion object {
        private val NET_HOSTS = setOf("www.youtube.com", "music.youtube.com", "a-v2.sndcdn.com", "wave.sndcdn.com")
        private val NET_SUFFIX = listOf(".yandex.net")
        private fun secretName(n: String): String { require(n == "ym" || n == "sc") { "неизвестное имя" }; return n }
    }
}
