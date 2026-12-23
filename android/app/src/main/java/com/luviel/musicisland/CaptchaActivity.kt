package com.luviel.musicisland

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.webkit.CookieManager
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject

/**
 * Проверка SoundCloud (DataDome): страница сайта с проверкой внутри. Решает её пользователь сам;
 * когда cookie datadome обновится, запрос повторяется.
 */
class CaptchaActivity : Activity() {
    private var web: WebView? = null
    private val handler = Handler(Looper.getMainLooper())
    private var poll: Runnable? = null
    private var first = ""

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val link = intent.getStringExtra("link") ?: ""
        val d = resources.displayMetrics.density
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(0xFF000000.toInt()) }
        root.addView(TextView(this).apply {
            text = "Проверка SoundCloud"
            setTextColor(0xFFFFFFFF.toInt()); textSize = 16f
            setPadding((16 * d).toInt(), (64 * d).toInt(), (16 * d).toInt(), (10 * d).toInt())
        })
        val w = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.userAgentString = ScPage.DESKTOP_UA // та же «личность», что у страницы, делающей запросы
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String?) {
                    if (url?.startsWith("https://soundcloud.com") != true) return
                    val js = "(function(){var o=document.getElementById('mi-cap');if(o)o.remove();var f=document.createElement('iframe');f.id='mi-cap';" +
                        "f.src=${JSONObject.quote(link)};f.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483647;background:#fff';document.body.appendChild(f)})()"
                    view.evaluateJavascript(js, null)
                }
            }
        }
        web = w
        root.addView(w, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(root)
        first = ScPage.cookie("datadome")
        poll = object : Runnable {
            override fun run() {
                val v = ScPage.cookie("datadome")
                if (v.isNotEmpty() && v != first) { handler.postDelayed({ done(true) }, 1500); return }
                handler.postDelayed(this, 1000)
            }
        }.also { handler.postDelayed(it, 1000) }
        handler.postDelayed({ done(false) }, 180000)
        w.loadUrl("https://soundcloud.com/")
    }

    private fun done(ok: Boolean) {
        val cb = pending; pending = null
        cb?.invoke(ok)
        if (!isFinishing) finish()
    }

    override fun onDestroy() {
        poll?.let { handler.removeCallbacks(it) }
        handler.removeCallbacksAndMessages(null)
        web?.destroy()
        pending?.let { pending = null; it(false) }
        super.onDestroy()
    }

    companion object {
        private var pending: ((Boolean) -> Unit)? = null

        fun start(ctx: Context, link: String, done: (Boolean) -> Unit) {
            pending?.invoke(false)
            pending = done
            ctx.startActivity(Intent(ctx, CaptchaActivity::class.java).putExtra("link", link).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }
}
