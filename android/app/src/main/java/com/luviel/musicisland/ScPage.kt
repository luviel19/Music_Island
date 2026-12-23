package com.luviel.musicisland

import android.annotation.SuppressLint
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/**
 * SoundCloud защищает запросы проверкой DataDome. Поэтому запросы к его API идут изнутри настоящей страницы
 * soundcloud.com (скрытый WebView с общими cookie): её скрипт держит куки в порядке. Токен входа добавляет
 * приложение, интерфейс его не видит.
 */
object ScPage {
    private val main = Handler(Looper.getMainLooper())
    private var web: WebView? = null
    private var loaded = false
    private val waiting = ArrayList<() -> Unit>()
    private val pending = HashMap<Int, (JSONObject) -> Unit>()
    private var seq = 0
    const val DESKTOP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"

    @SuppressLint("SetJavaScriptEnabled")
    private fun ensure(ctx: Context) {
        if (web != null) return
        val w = WebView(ctx.applicationContext)
        w.settings.javaScriptEnabled = true
        w.settings.domStorageEnabled = true
        w.settings.userAgentString = DESKTOP_UA // мобильный адрес m.soundcloud.com — другой origin, запросы к API там не проходят
        w.settings.mediaPlaybackRequiresUserGesture = true // страница сайта ничего не должна играть
        w.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val h = request.url.host ?: ""
                return !(h == "soundcloud.com" || h.endsWith(".soundcloud.com"))
            }
            override fun onPageFinished(view: WebView, url: String?) { ready() }
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(w, "ScHost", setOf("https://soundcloud.com")) { _, msg, _, isMain, _ ->
                if (!isMain) return@addWebMessageListener
                val o = try { JSONObject(msg.data ?: return@addWebMessageListener) } catch (_: Exception) { return@addWebMessageListener }
                android.util.Log.d("MI-sc", "reply id=${o.optInt("id")} status=${o.optInt("status")} len=${o.optString("text").length}")
                pending.remove(o.optInt("id"))?.invoke(o)
            }
        }
        if ((ctx.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            w.webChromeClient = object : android.webkit.WebChromeClient() {
                override fun onConsoleMessage(m: android.webkit.ConsoleMessage): Boolean {
                    android.util.Log.d("MI-sc", "${m.messageLevel()} ${m.message()} (${m.sourceId()}:${m.lineNumber()})"); return true
                }
            }
        }
        web = w
        w.loadUrl("https://soundcloud.com/")
        main.postDelayed({ ready() }, 15000) // не ждём страницу вечно
    }

    private fun ready() {
        android.util.Log.d("MI-sc", "ready, waiting=${waiting.size}")
        loaded = true
        val run = ArrayList(waiting); waiting.clear()
        run.forEach { it() }
    }

    /** Запрос из страницы soundcloud.com. done вызывается в главном потоке: {status, text}. */
    fun fetch(ctx: Context, url: String, method: String, headers: JSONObject, auth: Boolean, done: (JSONObject) -> Unit) {
        main.post {
            ensure(ctx)
            val id = ++seq
            val start: () -> Unit = {
                val h = JSONObject(headers.toString())
                if (auth) Secrets.get(ctx, "sc")?.let { h.put("Authorization", "OAuth $it") }
                pending[id] = done
                val js = "(function(){fetch(${JSONObject.quote(url)},{method:${JSONObject.quote(method)},headers:$h,credentials:'include'})" +
                    ".then(function(r){return r.text().then(function(t){return {status:r.status,text:t}})})" +
                    ".catch(function(e){return {status:0,text:String(e)}})" +
                    ".then(function(o){o.id=$id;ScHost.postMessage(JSON.stringify(o))})})()"
                web!!.evaluateJavascript(js, null)
                main.postDelayed({ pending.remove(id)?.invoke(JSONObject().put("status", 0).put("text", "таймаут")); Unit }, 40000)
            }
            if (loaded) start() else waiting.add(start)
        }
    }

    fun cookie(name: String): String {
        val c = android.webkit.CookieManager.getInstance().getCookie("https://soundcloud.com") ?: return ""
        return Regex("(?:^|;\\s*)$name=([^;]+)").find(c)?.groupValues?.get(1) ?: ""
    }
}
