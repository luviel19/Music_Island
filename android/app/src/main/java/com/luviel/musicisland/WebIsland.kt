package com.luviel.musicisland

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.min

/**
 * Остров = тот же интерфейс, что и на ПК (папка src/ десктопной версии), в окне поверх экрана.
 * Окно всегда равно размеру острова (его сообщает интерфейс через win:box), поэтому остальной экран остаётся рабочим.
 */
@SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
class WebIsland(private val ctx: Context, accessibility: Boolean) {
    private val wm = ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private val handler = Handler(Looper.getMainLooper())
    private val density = ctx.resources.displayMetrics.density
    private val bridge = WebBridge(ctx)
    private val debug = (ctx.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0
    private var attached = false
    private var boxW = 240f
    private var boxH = 38f
    private var shrinkJob: Runnable? = null
    private var extraH = 0f
    private var appliedExtra = 0f
    private var topDp = Prefs.top(ctx).toFloat() // где стоит остров: отступ сверху и сдвиг от центра, dp (их двигает палец и настройки)
    private var offXdp = Prefs.x(ctx).toFloat()
    private var suspended = false
    private var previewActive = false
    private val blocked get() = suspended || previewActive
    private val restorePreview = Runnable {
        previewActive = false
        if (attached) applyVisibility()
    }

    // Не выгружаем WebView. Повторный снимок продлевает паузу, не меняя позицию или состояние плеера.
    fun screenshotPreview() {
        if (!attached) return
        handler.removeCallbacks(restorePreview)
        if (!previewActive) {
            previewActive = true
            applyVisibility()
        }
        handler.postDelayed(restorePreview, 10_000L)
    }
    private var fullscreen = false // под островом полноэкранное приложение
    private var hiddenNow = false

    private val lp = WindowManager.LayoutParams(
        0, 0,
        if (accessibility) WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY else WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        FLAGS_PASSIVE, PixelFormat.TRANSLUCENT,
    ).apply {
        gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
        if (Build.VERSION.SDK_INT >= 30) layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
        else if (Build.VERSION.SDK_INT >= 28) layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        title = "MusicIsland"
        softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_PAN
    }

    private val web = WebView(ctx).apply {
        setBackgroundColor(Color.TRANSPARENT)
        overScrollMode = WebView.OVER_SCROLL_NEVER
        isVerticalScrollBarEnabled = false
        isHorizontalScrollBarEnabled = false
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false // музыка стартует сама, как в окне на ПК
        settings.setSupportZoom(false) // двойное касание не должно масштабировать остров
        settings.builtInZoomControls = false
        settings.textZoom = 100
        settings.useWideViewPort = true // нужен, чтобы WebView слушал viewport-meta (его ставит bridge.js)
        settings.loadWithOverviewMode = false
        settings.allowFileAccess = false
        settings.allowContentAccess = false
    }

    // Окно с интерфейсом всегда одного размера и касаний не принимает: изменение размера окна система Xiaomi анимирует,
    // и остров дёргался в угол. Размер острова меняет только прозрачное окно-«ловец» касаний, оно передаёт их странице.
    private val root = object : FrameLayout(ctx) {
        override fun onConfigurationChanged(config: android.content.res.Configuration) {
            super.onConfigurationChanged(config)
            post {
                if (attached) {
                    if (fullPlayer) fullSize()
                    applyZoom()
                    resize()
                    applyVisibility()
                }
            }
        }
    }

    private val touch = object : View(ctx) {
        override fun onTouchEvent(ev: MotionEvent): Boolean {
            // касание вне острова: интерфейс сворачивается так же, как при уходе курсора на ПК
            if (ev.action == MotionEvent.ACTION_OUTSIDE) { web.evaluateJavascript("window.__outside&&__outside()", null); return false }
            val c = MotionEvent.obtain(ev)
            c.offsetLocation((lp.width - tlp.width) / 2f, 0f)
            web.dispatchTouchEvent(c)
            c.recycle()
            return true
        }
    }
    private val probe = View(ctx)
    private val plp = WindowManager.LayoutParams(
        1, 1,
        if (accessibility) WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY else WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
        PixelFormat.TRANSLUCENT,
    ).apply { gravity = Gravity.TOP or Gravity.START; title = "MusicIslandProbe" }
    private val tlp = WindowManager.LayoutParams(
        0, 0,
        if (accessibility) WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY else WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        FLAGS_TOUCH, PixelFormat.TRANSLUCENT,
    ).apply {
        gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
        if (Build.VERSION.SDK_INT >= 30) layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
        else if (Build.VERSION.SDK_INT >= 28) layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        title = "MusicIslandTouch"
    }

    private val regularInsets = if (Build.VERSION.SDK_INT >= 30) lp.fitInsetsTypes else 0
    private fun setFullPlayer(enabled: Boolean) {
        fullPlayer = enabled
        if (Build.VERSION.SDK_INT >= 30) {
            val types = if (enabled) 0 else regularInsets
            lp.setFitInsetsTypes(types)
            tlp.setFitInsetsTypes(types)
        }
    }

    init {
        root.addView(web, FrameLayout.LayoutParams(-1, -1))
        val loader = WebViewAssetLoader.Builder()
            .setDomain(DOMAIN)
            .addPathHandler("/app/", WebViewAssetLoader.AssetsPathHandler(ctx))
            .build()
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                loader.shouldInterceptRequest(request.url) ?: audioProxy(request)
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = request.url.host != DOMAIN // чужие адреса не открываем
            override fun onPageFinished(view: WebView, url: String?) {
                Dbg.log("pageFinished $url")
                if (!attached || url?.startsWith("$ORIGIN/app/") != true) return
                applyZoom(true)
                drawing = null
                sentSaving = null
                updateEnergy()
                updateDrawing()
            }
            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                Dbg.log("renderer gone crash=${detail.didCrash()}")
                return true
            }
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "Android", setOf(ORIGIN)) { _, msg, _, isMain, _ -> if (isMain) onMessage(msg) }
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            val js = "window.__z0=${zoom()};\n" +listOf(R.raw.bridge, R.raw.blobaudio, R.raw.local).joinToString("\n") { ctx.resources.openRawResource(it).bufferedReader().use { r -> r.readText() } }
            WebViewCompat.addDocumentStartJavaScript(web, js, setOf(ORIGIN))
        }
        if (debug) {
            WebView.setWebContentsDebuggingEnabled(true)
            web.webChromeClient = object : android.webkit.WebChromeClient() {
                override fun onConsoleMessage(m: android.webkit.ConsoleMessage): Boolean {
                    android.util.Log.d("MI-web", "${m.messageLevel()} ${m.message()} (${m.sourceId()}:${m.lineNumber()})")
                    return true
                }
            }
        }
        // полноэкранные приложения (видео, игры) убирают строку состояния: крошечное окно-датчик у верхнего края
        // окажется на самом краю экрана, только если строки состояния над ним нет
        probe.addOnLayoutChangeListener { v, _, _, _, _, _, _, _, _ ->
            val loc = IntArray(2); v.getLocationOnScreen(loc)
            val fs = loc[1] <= 0
            if (fs != fullscreen) {
                fullscreen = fs
                Dbg.log("fullscreen=$fs probeY=${loc[1]}")
                applyVisibility()
            }
        }
    }

    private fun isLandscape(): Boolean {
        val m = ctx.resources.displayMetrics
        return if (Build.VERSION.SDK_INT >= 30) wm.currentWindowMetrics.bounds.let { it.width() > it.height() } else m.widthPixels > m.heightPixels
    }

    /** Остров виден, если экран входа не открыт и под ним нет полноэкранного приложения (или в настройках это выключено). */
    private var hideForApp=false
    private var fullPlayer=false
    private var ringOn=false
    private var ringColor=Color.WHITE
    private var energy=0f
    private val ring=object:View(ctx){
        private val paint=android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply{
            style=android.graphics.Paint.Style.STROKE
            strokeCap=android.graphics.Paint.Cap.ROUND
        }
        override fun onDraw(canvas:android.graphics.Canvas){
            val x=width*.5f;val y=height*.5f;val r=min(x,y)-density*3
            paint.color=ringColor;paint.strokeWidth=density*(1.3f+energy*1.6f)
            paint.alpha=90;canvas.drawCircle(x,y,r,paint)
            paint.alpha=240
            canvas.drawArc(x-r,y-r,x+r,y+r,-90f,65+energy*280,false,paint)
        }
    }
    private fun syncRing(){
        if(!attached||drawing==false||!ringOn||hiddenNow||blocked||fullPlayer||isLandscape()){
            if(ring.isAttachedToWindow)runCatching{wm.removeViewImmediate(ring)}
            return
        }
        val cut=if(Build.VERSION.SDK_INT>=30)wm.currentWindowMetrics.windowInsets.displayCutout?.boundingRects?.firstOrNull{it.top==0}
            else if(Build.VERSION.SDK_INT>=28)root.rootWindowInsets?.displayCutout?.boundingRects?.firstOrNull{it.top==0} else null
        val size=max((27*density).toInt(),(cut?.height()?:0)+(6*density).toInt())
        val p=WindowManager.LayoutParams(size,size,lp.type,FLAGS_PASSIVE,PixelFormat.TRANSLUCENT).apply{
            gravity=Gravity.TOP or Gravity.LEFT
            x=(cut?.centerX()?:ctx.resources.displayMetrics.widthPixels/2)-size/2
            y=max(0,(cut?.centerY()?:(density*16).toInt())-size/2)
            if(Build.VERSION.SDK_INT>=28)layoutInDisplayCutoutMode=lp.layoutInDisplayCutoutMode
        }
        runCatching{if(ring.isAttachedToWindow)wm.updateViewLayout(ring,p) else wm.addView(ring,p)}
    }
    fun foreground(pkg:String){
        val next=Prefs.of(ctx).getStringSet("hiddenApps",emptySet())?.contains(pkg)==true
        if(next!=hideForApp){hideForApp=next;applyVisibility()}
    }
    private var fullWidth = 0
    private var fullHeight = 0
    private fun fullSize() {
        var top = 0
        var bottom = 0
        if (Build.VERSION.SDK_INT >= 30) {
            val metrics = wm.currentWindowMetrics
            fullWidth = metrics.bounds.width()
            fullHeight = metrics.bounds.height()
            val bars = metrics.windowInsets.getInsetsIgnoringVisibility(
                android.view.WindowInsets.Type.systemBars() or android.view.WindowInsets.Type.displayCutout()
            )
            top = bars.top
            bottom = bars.bottom
        } else {
            @Suppress("DEPRECATION")
            val metrics = android.util.DisplayMetrics().also { wm.defaultDisplay.getRealMetrics(it) }
            fullWidth = metrics.widthPixels
            fullHeight = metrics.heightPixels
        }
        val scale = zoom() * density
        web.evaluateJavascript("window.__safeArea&&__safeArea(${top / scale},${bottom / scale})", null)
    }
    private val power = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
    private var sentSaving: Boolean? = null
    private var warm = false
    private var stopThermal: (() -> Unit)? = null

    private fun updateEnergy() {
        val saving = warm || power.isPowerSaveMode
        if (!attached || sentSaving == saving) return
        sentSaving = saving
        command(if (saving) "energy:save" else "energy:normal")
    }

    // Keep references to API 29 types inside this guarded method. No polling.
    @android.annotation.TargetApi(29)
    private fun watchThermal(): () -> Unit {
        val listener = PowerManager.OnThermalStatusChangedListener { status ->
            if (attached) {
                warm = status >= PowerManager.THERMAL_STATUS_LIGHT
                updateEnergy()
            }
        }
        power.addThermalStatusListener(listener)
        return { power.removeThermalStatusListener(listener) }
    }

    private var drawing: Boolean? = null
    private fun updateDrawing(awake: Boolean = power.isInteractive) {
        val visible = attached && !hiddenNow && !blocked && awake
        if (visible == drawing) return
        drawing = visible
        if (attached) command(if (visible) "drawing:on" else "drawing:off")
        syncRing()
    }
    // A mobile data/Wi-Fi handoff can leave the old HTTPS request hanging.
    private val networks = ctx.getSystemService(android.net.ConnectivityManager::class.java)
    private val networkCallback = object : android.net.ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: android.net.Network) {
            handler.post { if (attached) command("network:online") }
        }
    }
    private val screenReceiver=object:android.content.BroadcastReceiver(){
        override fun onReceive(context: Context, intent: android.content.Intent) {
            when (intent.action) {
                android.content.Intent.ACTION_SCREEN_OFF -> updateDrawing(false)
                android.content.Intent.ACTION_SCREEN_ON -> { updateEnergy(); updateDrawing(true) }
                android.content.Intent.ACTION_USER_PRESENT -> if (attached && !blocked && !hiddenNow) {
                    web.evaluateJavascript("window.Welcome?.unlock()", null)
                }
                PowerManager.ACTION_POWER_SAVE_MODE_CHANGED -> updateEnergy()
            }
        }
    }
    private fun applyVisibility() {
        handler.post {
            if (!attached) return@post
            val hide = !fullPlayer && (hideForApp || Prefs.hideFullscreen(ctx) && (fullscreen || isLandscape()))
            root.visibility = if (blocked) View.GONE else View.VISIBLE
            // прозрачность окна, а не вида: страница живёт дальше, музыка и таймеры не останавливаются
            lp.alpha = if (hide) 0f else 1f
            touch.visibility = if (blocked || hide) View.GONE else View.VISIBLE
            if (hide && !hiddenNow) web.evaluateJavascript("window.__outside&&__outside()", null)
            val changed = hide != hiddenNow
            hiddenNow = hide
            updateDrawing()
            syncRing()
            if (changed) Dbg.log("hide=$hide fs=$fullscreen land=${isLandscape()}")
            if (changed) { lastLayout = ""; resize() } // окно уезжает за экран: надёжнее, чем прозрачность
        }
    }

    // ---------- сообщения от интерфейса ----------

    private fun onMessage(m: WebMessageCompat) {
        val o = try { JSONObject(m.data ?: return) } catch (_: Exception) { return }
        val name = o.optString("n")
        if (debug && name != "media:state") android.util.Log.d("MI-web", "msg $name")
        val args = o.optJSONArray("a") ?: JSONArray()
        if (o.optString("t") == "i") {
            val id = o.optInt("id")
            bridge.invoke(name, args) { json ->
                handler.post { web.evaluateJavascript("__nr($id,${JSONObject.quote(json)})", null) }
            }
        } else when (name) {
            "mi:full" -> {
                setFullPlayer(args.optBoolean(0))
                shrinkJob?.let(handler::removeCallbacks)
                if (fullPlayer) fullSize()
                applyZoom()
                applyVisibility()
                // При выходе следующее win:box уже содержит размеры нового экрана.
                if (fullPlayer) resize()
            }
            "mi:hideForShot" -> screenshotPreview()
            "mi:ring" -> if (ringOn != args.optBoolean(0)) {
                ringOn = args.optBoolean(0)
                syncRing()
            }
            "mi:beat" -> if(ringOn) {
                val rgb=args.optString(0).split(',').mapNotNull{it.trim().toIntOrNull()?.coerceIn(0,255)}
                if(rgb.size==3)ringColor=Color.rgb(rgb[0],rgb[1],rgb[2])
                energy=args.optDouble(1,0.0).toFloat().coerceIn(0f,1f)
                ring.invalidate()
            }
            "mi:vibrate" -> touch.performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY)
            "mi:scan" -> runCatching {
                ctx.startActivity(android.content.Intent(ctx, PairScannerActivity::class.java)
                    .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
            }.onFailure {
                android.widget.Toast.makeText(ctx, "Не удалось открыть камеру. Введи код вручную.", android.widget.Toast.LENGTH_LONG).show()
            }
            "mi:recognize","mi:pair" -> runCatching {
                val activity=if(name=="mi:pair")PairActivity::class.java else SongActivity::class.java
                ctx.startActivity(android.content.Intent(ctx,activity).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            "win:box" -> { applyZoom(); setBox(args.optDouble(0, 240.0).toFloat(), args.optDouble(1, 38.0).toFloat()) }
            "mi:log" -> Dbg.log("page: " + args.optString(0))
            "win:focusable" -> setFocusable(args.optBoolean(0))
            "mi:state" -> args.optJSONObject(0)?.let {
                PlaybackService.update(ctx, it.optString("t"), it.optString("a"), it.optString("c"), it.optBoolean("p"), it.optBoolean("w"))
                if (WebSettings.get(ctx).optString("source") != "media") Scrobbler.feed(ctx, "island", it.optString("t"), it.optString("a"), it.optInt("d"), it.optBoolean("p"))
            }
            "win:extra" -> { extraH = args.optDouble(0, 0.0).toFloat(); setBox(boxW, boxH) }
        }
    }

    /**
     * Звук Яндекс Музыки играет с чужого домена без CORS-заголовков, а эквалайзеру нужен <audio crossorigin>.
     * На ПК заголовок добавляет Electron, здесь запрос выполняется самим приложением и отдаётся с разрешением.
     */
    private fun audioProxy(r: WebResourceRequest): WebResourceResponse? {
        val u = r.url
        val host = u.host ?: return null
        if (u.scheme != "https" || r.method != "GET" || !(host == "api.music.yandex.net" && u.path?.startsWith("/get-mp3") == true)) return null
        val range = r.requestHeaders["Range"]
        val key = u.toString()
        val track = u.getQueryParameter("mi_t")
        val prefetch = u.getQueryParameter("mi_pf") != null
        val full = u.getQueryParameter("mi_full") != null
        val clean = u.buildUpon().clearQuery().apply {
            for (n in u.queryParameterNames) if (!n.startsWith("mi_")) for (v in u.getQueryParameters(n)) appendQueryParameter(n, v)
        }.build().toString()
        val cacheKey = if (track != null) "t$track" else clean
        if (prefetch) { // страница просит заранее скачать один из следующих треков
            val h = hashMapOf("Access-Control-Allow-Origin" to ORIGIN)
            val busy = synchronized(audioCache) { audioCache.entries.any { it.key != cacheKey && it.value.active } }
            if (busy) return WebResourceResponse("image/gif", null, 429, "Busy", h, java.io.ByteArrayInputStream(ByteArray(0))) // одна закачка за раз: канал узкий
            audioBuf(cacheKey, clean, wait = false)
            return WebResourceResponse("image/gif", null, 200, "OK", h, java.io.ByteArrayInputStream(GIF))
        }
        if (full) { // чужая закачка уже идёт, а этого трека ещё нет: не отнимаем канал у играющего, страница попробует позже
            val h = hashMapOf("Access-Control-Allow-Origin" to ORIGIN)
            val known = synchronized(audioCache) { audioCache[cacheKey]?.let { !it.failed && !it.cancelled } == true }
            val busy = synchronized(audioCache) { audioCache.entries.any { it.key != cacheKey && it.value.active } }
            if (!known && busy) return WebResourceResponse("audio/mpeg", null, 429, "Busy", h, java.io.ByteArrayInputStream(ByteArray(0)))
        }
        val buf = audioBuf(cacheKey, clean, wait = true)
        if (full) { // страница забирает трек целиком обычным запросом (для воспроизведения из blob)
            val h = hashMapOf("Access-Control-Allow-Origin" to ORIGIN)
            if (buf == null) return WebResourceResponse("audio/mpeg", null, 503, "Unavailable", h, java.io.ByteArrayInputStream(ByteArray(0)))
            h["Content-Length"] = buf.total.toString()
            return WebResourceResponse("audio/mpeg", null, 200, "OK", h, buf.stream(0, buf.total - 1))
        }
        if (buf != null) return serveBytes(buf, range)
        return streamAudio(clean, range)
    }

    /**
     * Трек качается в память одним потоком и докачивается с места обрыва, если сеть моргнула (на мобильной сети это бывает часто).
     * Плееру части трека отдаются уже из памяти, поэтому его собственные запросы по сети не нужны.
     */
    private class AudioBuf(val url: String) {
        @Volatile var total = -1
        @Volatile var filled = 0
        @Volatile var failed = false
        @Volatile var cancelled = false
        val active get() = !failed && !cancelled && (total < 0 || filled < total)
        var data = ByteArray(0)
        val lock = Object()

        fun start() = Thread {
            var errors = 0
            val t0 = System.currentTimeMillis()
            while (!cancelled && (total < 0 || filled < total)) {
                val from = filled
                var c: java.net.HttpURLConnection? = null
                try {
                    c = openAudio(url, if (from > 0) "bytes=$from-" else null)
                    val code = c.responseCode
                    if (code != 200 && code != 206) throw java.io.IOException("code $code")
                    if (total < 0) {
                        val len = c.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
                        if (len <= 0 || len > MAX_CACHED) { failed = true; break }
                        data = ByteArray(len.toInt())
                        synchronized(lock) { total = len.toInt(); lock.notifyAll() }
                    } else if (code != 206) throw java.io.IOException("no range")
                    c.inputStream.use { i ->
                        while (!cancelled && filled < total) {
                            val n = i.read(data, filled, minOf(32768, total - filled))
                            if (n <= 0) break
                            synchronized(lock) { filled += n; lock.notifyAll() }
                            errors = 0
                            if (filled >= total) break
                        }
                    }
                    if (filled < total && filled == from) throw java.io.IOException("empty")
                } catch (e: Exception) {
                    if (++errors > 8) { Dbg.log("audio give up at $filled/$total: $e"); failed = true; break }
                    Dbg.log("audio retry $errors at $filled/$total: $e")
                    try { Thread.sleep(minOf(500L * errors, 4000L)) } catch (_: InterruptedException) { break }
                } finally { c?.disconnect() }
            }
            if (filled >= total && total > 0) Dbg.log("audio loaded $total in ${System.currentTimeMillis() - t0}ms")
            synchronized(lock) { if (filled < total || total < 0) failed = true; lock.notifyAll() }
        }.also { it.isDaemon = true }.start()

        /** Поток для диапазона [from, to]: ждёт, пока нужные байты докачаются. */
        fun stream(from: Int, to: Int) = object : java.io.InputStream() {
            var pos = from
            var logged = false
            override fun close() { if (pos <= to) Dbg.log("closed early $from-$to at $pos") }
            override fun read(): Int { val b = ByteArray(1); return if (read(b, 0, 1) <= 0) -1 else b[0].toInt() and 0xff }
            override fun read(b: ByteArray, off: Int, len: Int): Int {
                if (pos > to) return -1
                if (pos == from && !logged) { logged = true; Dbg.log("serve $from-$to filled=$filled/$total") }
                val waitUntil = System.currentTimeMillis() + 60_000
                synchronized(lock) {
                    while (filled <= pos && !failed && !cancelled) {
                        if (System.currentTimeMillis() > waitUntil) { Dbg.log("wait timeout at $pos filled=$filled/$total"); throw java.io.IOException("audio wait timeout") }
                        lock.wait(1000)
                    }
                    if (filled <= pos) { Dbg.log("incomplete at $pos filled=$filled/$total failed=$failed cancelled=$cancelled"); throw java.io.IOException("audio incomplete at $pos") }
                }
                val n = minOf(len, minOf(filled, to + 1) - pos)
                System.arraycopy(data, pos, b, off, n)
                pos += n
                return n
            }
        }
    }

    private fun audioBuf(key: String, url: String, wait: Boolean): AudioBuf? {
        val b = synchronized(audioCache) {
            audioCache[key]?.takeIf { !it.failed && !it.cancelled }
                ?: AudioBuf(url).also { nb ->
                    audioCache.remove(key)?.cancelled = true
                    audioCache[key] = nb
                    nb.start()
                    while (audioCache.size > 5) audioCache.remove(audioCache.keys.first())?.cancelled = true
                }
        }
        if (!wait) return b
        synchronized(b.lock) {
            val until = System.currentTimeMillis() + 20_000
            while (b.total < 0 && !b.failed && System.currentTimeMillis() < until) b.lock.wait(500)
        }
        if (b.total < 0) { synchronized(audioCache) { if (audioCache[key] === b) audioCache.remove(key) }; b.cancelled = true; return null }
        return b
    }

    private fun serveBytes(buf: AudioBuf, range: String?): WebResourceResponse {
        val total = buf.total
        val m = range?.let { Regex("bytes=([0-9]*)-([0-9]*)").find(it) }
        val h = HashMap<String, String>()
        h["Access-Control-Allow-Origin"] = ORIGIN
        h["Access-Control-Expose-Headers"] = "Content-Range, Content-Length, Accept-Ranges"
        h["Accept-Ranges"] = "bytes"
        if (m == null) {
            h["Content-Length"] = total.toString()
            return WebResourceResponse("audio/mpeg", null, 200, "OK", h, buf.stream(0, total - 1))
        }
        val sGroup = m.groupValues[1]; val eGroup = m.groupValues[2]
        val start: Int; val end: Int
        if (sGroup.isEmpty()) { start = maxOf(0, total - (eGroup.toIntOrNull() ?: 0)); end = total - 1 } // bytes=-N: последние N байт
        else { start = minOf(sGroup.toLong(), total.toLong()).toInt(); end = minOf(eGroup.toLongOrNull() ?: (total - 1L), total - 1L).toInt() }
        if (start > end) {
            h["Content-Range"] = "bytes */$total"
            return WebResourceResponse("audio/mpeg", null, 416, "Range Not Satisfiable", h, java.io.ByteArrayInputStream(ByteArray(0)))
        }
        h["Content-Range"] = "bytes $start-$end/$total"
        h["Content-Length"] = (end - start + 1).toString()
        return WebResourceResponse("audio/mpeg", null, 206, "Partial Content", h, buf.stream(start, end))
    }

    private fun streamAudio(key: String, range: String?): WebResourceResponse? {
        val u = android.net.Uri.parse(key)
        return try {
            val m = range?.let { Regex("bytes=([0-9]+)-([0-9]*)").find(it) }
            val start = m?.groupValues?.get(1)?.toLongOrNull() ?: 0L
            val end = m?.groupValues?.get(2)?.toLongOrNull() ?: -1L
            val c = openAudio(u.toString(), range)
            val code = c.responseCode
            val h = HashMap<String, String>()
            for (k in listOf("Content-Range", "Content-Length", "Accept-Ranges")) c.getHeaderField(k)?.let { h[k] = it }
            h["Access-Control-Allow-Origin"] = ORIGIN
            h["Access-Control-Expose-Headers"] = "Content-Range, Content-Length, Accept-Ranges"
            val body: java.io.InputStream? = if (code >= 400) c.errorStream
                else ResumableStream(u.toString(), start, end, c.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L, c.inputStream)
            WebResourceResponse(c.contentType?.substringBefore(';') ?: "audio/mpeg", null, code, c.responseMessage?.ifBlank { null } ?: "OK", h, body)
        } catch (e: Exception) { Dbg.log("audio proxy fail: $e"); null }
    }


    /** Поток звука, который при обрыве соединения посреди трека сам переподключается с места обрыва, не прерывая воспроизведение. */
    private inner class ResumableStream(
        val url: String, val start: Long, val end: Long, val length: Long, first: java.io.InputStream,
    ) : java.io.InputStream() {
        private var cur: java.io.InputStream? = first
        private var pos = 0L
        private var fails = 0
        private val t0 = System.currentTimeMillis()

        override fun read(): Int { val b = ByteArray(1); return if (read(b, 0, 1) <= 0) -1 else b[0].toInt() and 0xff }

        override fun read(buf: ByteArray, off: Int, len: Int): Int {
            while (true) {
                val done = length >= 0 && pos >= length
                if (done) return -1
                try {
                    val i = cur ?: reopen()
                    val n = i.read(buf, off, len)
                    if (n > 0) { pos += n; fails = 0; return n }
                    if (n < 0 && length < 0) return -1
                    throw java.io.IOException("eof")
                } catch (e: java.io.IOException) {
                    Dbg.log("audio break at ${start + pos} fails=$fails: ${e.message}")
                    try { cur?.close() } catch (_: Exception) {}
                    cur = null
                    if (++fails > 6) throw e
                    try { Thread.sleep(300L * fails) } catch (_: InterruptedException) { throw e }
                }
            }
        }

        private fun reopen(): java.io.InputStream {
            val from = start + pos
            val c = openAudio(url, "bytes=$from-" + (if (end >= 0) end.toString() else ""))
            if (c.responseCode != 206) throw java.io.IOException("resume ${c.responseCode}")
            return c.inputStream.also { cur = it }
        }

        override fun available() = try { cur?.available() ?: 0 } catch (_: Exception) { 0 }
        override fun close() { Dbg.log("audio close from=$start read=$pos of ${if (length >= 0) length else -1} in ${System.currentTimeMillis() - t0}ms"); try { cur?.close() } catch (_: Exception) {}; cur = null }
    }

    /** Команда плееру острова (из наушников, уведомления или экрана блокировки): toggle, next, prev. */
    fun command(name: String) {
        handler.post { web.evaluateJavascript("window.__ne&&__ne('cmd',${JSONObject.quote(JSONArray().put(name).toString())})", null) }
    }

    private fun zoom(): Float {
        val m = ctx.resources.displayMetrics
        if (fullPlayer) return min(fullWidth, fullHeight) / (density * 460f)
        val widthDp = min(m.widthPixels, m.heightPixels) / density // по короткой стороне: в альбомной ориентации остров не растёт
        return min(1f, (widthDp - 16f) / 460f)
    }

    private var appliedZoom = -1f
    private fun applyZoom(force: Boolean = false) {
        val z = zoom()
        if (!force && z == appliedZoom) return // повторная перестройка страницы при каждом действии даёт дрожание
        appliedZoom = z
        web.evaluateJavascript("window.__zoom&&__zoom($z)", null)
    }

    /** Размер окна под остров; сворачивается с задержкой, чтобы анимация интерфейса успела дойти до конца. */
    private fun setBox(w: Float, h: Float) {
        if (debug) handler.postDelayed({
            web.evaluateJavascript("JSON.stringify({dpr:devicePixelRatio,vv:visualViewport&&visualViewport.scale,bw:document.body.style.width,iw:innerWidth,ih:innerHeight,z:document.body.style.transform,r:['#island','.l-expanded','#cover','.top','.progress','.controls','#play','.tools'].map(function(s){var b=document.querySelector(s).getBoundingClientRect();return s+':'+[b.left,b.top,b.width,b.height].map(Math.round).join(',')})})") {
                android.util.Log.d("MI-web", "layout $it")
            }
        }, 1200)
        val grow = w >= boxW && h >= boxH && extraH >= appliedExtra
        boxW = w; boxH = h; appliedExtra = extraH
        shrinkJob?.let { handler.removeCallbacks(it) }
        if (grow || fullPlayer || lp.width == fullWidth) resize() else {
            shrinkJob = Runnable { resize() }.also { handler.postDelayed(it, 305) }
        }
    }

    private fun resize() {
        val z = zoom()
        val d = density
        // окно с интерфейсом вмещает самое большое состояние острова и меню площадок
        lp.width = if (fullPlayer) fullWidth else max(1, (460f * z * d).toInt())
        lp.height = if (fullPlayer) fullHeight else max(1, (max(BIG_H,boxH+9f) * z * d).toInt())
        val screenW = ctx.resources.displayMetrics.widthPixels
        val maxX = max(0, (screenW - lp.width) / 2)
        lp.x = if(fullPlayer) 0 else (offXdp * d).toInt().coerceIn(-maxX, maxX)
        lp.y = if (hiddenNow) -20000 else if(fullPlayer) 0 else (topDp * d - 8f * z * d).toInt()
        tlp.width = if (fullPlayer) fullWidth else max(1, (boxW * z * d).toInt())
        // интерфейс держит остров на 8 px ниже верха страницы; открытое меню площадок тянет окно ещё ниже
        tlp.height = if (fullPlayer) fullHeight else max(1, (max(boxH + 8f, appliedExtra) * z * d).toInt())
        tlp.y = lp.y
        tlp.x = lp.x
        if (!attached) return
        val sig = "${lp.width}x${lp.height}@${lp.x},${lp.y}"
        if (sig != lastLayout) { lastLayout = sig; wm.updateViewLayout(root, lp) }
        val tsig = "${tlp.width}x${tlp.height}@${tlp.x},${tlp.y}"
        if (tsig != lastTouch) { lastTouch = tsig; wm.updateViewLayout(touch, tlp) }
    }
    private var lastLayout = ""
    private var lastTouch = ""

    private fun setFocusable(on: Boolean) {
        lp.flags = if (on) FLAGS_PASSIVE and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE.inv() else FLAGS_PASSIVE
        if (attached) wm.updateViewLayout(root, lp)
        if (on) web.requestFocus()
    }

    // ---------- окно ----------

    fun applyPrefs() {
        topDp = Prefs.top(ctx).toFloat(); offXdp = Prefs.x(ctx).toFloat()
        if (!Prefs.enabled(ctx)) { hide(); return }
        show()
        if (fullPlayer) fullSize()
        resize()
        applyZoom()
        applyVisibility()
    }

    private fun show() {
        if (attached) return
        resize()
        try {
            wm.addView(root, lp)
            wm.addView(touch, tlp)
            try { wm.addView(probe, plp) } catch (_: Exception) {}
            attached = true
            val filter = android.content.IntentFilter(android.content.Intent.ACTION_SCREEN_OFF).apply {
                addAction(android.content.Intent.ACTION_SCREEN_ON)
                addAction(android.content.Intent.ACTION_USER_PRESENT)
                addAction(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED)
            }
            if(Build.VERSION.SDK_INT>=33)ctx.registerReceiver(screenReceiver,filter,Context.RECEIVER_NOT_EXPORTED)
            else ctx.registerReceiver(screenReceiver,filter)
            if (Build.VERSION.SDK_INT >= 29) stopThermal = runCatching { watchThermal() }.getOrNull()
            runCatching { networks.registerDefaultNetworkCallback(networkCallback) }
            web.loadUrl("$ORIGIN/app/index.html")
        } catch (_: Exception) { /* нет разрешения на оверлей */ }
    }

    /** Пока открыт экран входа, остров не должен перекрывать страницу. */
    fun suspend(on: Boolean) { suspended = on; applyVisibility() }

    fun hide() {
        if (!attached) return
        DiscordBridge.stop()
        runCatching { stopThermal?.invoke() }
        stopThermal = null
        warm = false
        sentSaving = null
        runCatching { networks.unregisterNetworkCallback(networkCallback) }
        runCatching{ctx.unregisterReceiver(screenReceiver)}
        handler.removeCallbacks(restorePreview)
        shrinkJob?.let(handler::removeCallbacks)
        previewActive = false
        setFullPlayer(false)
        drawing=null;ringOn=false;syncRing()
        try { wm.removeView(probe) } catch (_: Exception) {}
        try { wm.removeView(touch) } catch (_: Exception) {}
        try { wm.removeView(root) } catch (_: Exception) {}
        attached = false
        lastLayout = ""; lastTouch = ""
        web.loadUrl("about:blank")
    }

    fun release() {
        hide()
        bridge.close()
        web.destroy()
    }

    // show() needs the screen receiver and network callback to be initialized.
    init { applyPrefs() }

    companion object {
        const val DOMAIN = "appassets.androidplatform.net"
        const val ORIGIN = "https://$DOMAIN"
        private const val MAX_CACHED = 40_000_000L
        private val GIF = android.util.Base64.decode("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", android.util.Base64.DEFAULT)
        private val audioCache = LinkedHashMap<String, AudioBuf>()
        private fun openAudio(url: String, range: String?): java.net.HttpURLConnection {
            val c = java.net.URL(url).openConnection() as java.net.HttpURLConnection
            c.connectTimeout = 10000; c.readTimeout = 12000
            range?.let { c.setRequestProperty("Range", it) }
            c.setRequestProperty("User-Agent", "Yandex-Music-API")
            return c
        }

        private const val BIG_H = 500f // css-px: самое высокое состояние острова (372) и выпадающее меню (до 385)
        private const val FLAGS_PASSIVE = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
            WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
            WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED // окно не из Activity: без флага WebView рисует программно и анимации тормозят
        private const val FLAGS_TOUCH = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
            WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
            WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH
    }
}
