package com.luviel.musicisland

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import android.widget.TextView
import java.net.URLDecoder

/**
 * Вход в площадку: её страница авторизации в WebView, как окно входа в десктопной версии.
 * Яндекс: токен берётся из адреса, на который страница перенаправляет. SoundCloud: из cookie oauth_token.
 * Пароль приложение не видит.
 */
class LoginActivity : Activity() {
    private var web: WebView? = null
    private val handler = Handler(Looper.getMainLooper())
    private var poll: Runnable? = null
    private lateinit var kind: String

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        kind = intent.getStringExtra("kind") ?: "ym"
        val d = resources.displayMetrics.density
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(0xFF000000.toInt()) }
        // верх экрана занимает остров, поэтому заголовок ниже
        root.addView(TextView(this).apply {
            text = if (kind == "sc") "Вход в SoundCloud" else "Вход в Яндекс Музыку"
            setTextColor(0xFFFFFFFF.toInt()); textSize = 16f
            setPadding((16 * d).toInt(), (64 * d).toInt(), (16 * d).toInt(), (10 * d).toInt())
        })
        val w = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            if (kind == "sc") settings.userAgentString = ScPage.DESKTOP_UA // та же «личность», что у страницы, делающей запросы
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = check(request.url.toString())
                override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) { check(url) }
                override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) { check(url) }
            }
        }
        web = w
        root.addView(w, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(root)
        if (kind == "sc") {
            CookieManager.getInstance().setAcceptCookie(true)
            poll = object : Runnable {
                override fun run() {
                    val c = CookieManager.getInstance().getCookie("https://soundcloud.com") ?: ""
                    val m = Regex("(?:^|;\\s*)oauth_token=([^;]+)").find(c)
                    if (m != null) { finish(URLDecoder.decode(m.groupValues[1], "UTF-8")); return }
                    handler.postDelayed(this, 1200)
                }
            }.also { handler.postDelayed(it, 1200) }
            w.loadUrl("https://soundcloud.com/signin")
        } else {
            w.loadUrl("https://oauth.yandex.ru/authorize?response_type=token&client_id=$CLIENT_ID")
        }
    }

    private fun check(url: String): Boolean {
        if (kind != "ym") return false
        val m = Regex("access_token=([^&]+)").find(url) ?: return false
        finish(m.groupValues[1])
        return true
    }

    private fun finish(token: String?) {
        val cb = pending[kind]; pending.remove(kind)
        cb?.invoke(token)
        if (!isFinishing) finish()
    }

    override fun onDestroy() {
        poll?.let { handler.removeCallbacks(it) }
        web?.destroy()
        pending.remove(kind)?.invoke(null) // окно закрыли без входа
        super.onDestroy()
    }

    companion object {
        // Публичный client_id официального Android-клиента (его же используют неофициальные библиотеки)
        const val CLIENT_ID = "23cabbbdc6cd418abb4b39c32c41195d"
        private val pending = HashMap<String, (String?) -> Unit>()

        fun start(ctx: Context, kind: String, done: (String?) -> Unit) {
            pending.remove(kind)?.invoke(null)
            pending[kind] = done
            ctx.startActivity(Intent(ctx, LoginActivity::class.java).putExtra("kind", kind).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }
}
