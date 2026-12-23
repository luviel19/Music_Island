package com.luviel.musicisland

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast

/** Экран настройки: разрешения, параметры острова и подсказки для Xiaomi (HyperOS / MIUI). */
class MainActivity : Activity() {
    private class Step(val chip: TextView, val action: TextView, val ok: () -> Boolean, val title: String)

    private val steps = ArrayList<Step>()
    private lateinit var heroTitle: TextView
    private lateinit var heroText: TextView

    private val bg = 0xFF0B0614.toInt()
    private val card = 0xFF17102A.toInt()
    private val dim = 0xFFA79DBF.toInt()
    private val good = 0xFF5EE0A0.toInt()
    private val warn = 0xFFFFB454.toInt()

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = bg
        window.navigationBarColor = bg
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(16), dp(16), dp(16), dp(32)) }
        setContentView(ScrollView(this).apply { setBackgroundColor(bg); isVerticalScrollBarEnabled = false; addView(col) })

        col.addView(hero())

        val names = arrayOf("Начало", "Остров", "Плеер", "Last.fm")
        val pages = names.map { LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; visibility = View.GONE } }
        col.addView(tabBar(names, pages))
        pages.forEach { col.addView(it) }

        // Начало: разрешения и работа в фоне
        val start = pages[0]
        start.addView(heading("Настройка", "Три разрешения нужны, чтобы остров стоял поверх экрана и видел, что играет."))
        step(start, 1, "Поверх других окон", "Чтобы остров можно было нарисовать над приложениями.", "Открыть настройку",
            { Settings.canDrawOverlays(this) }) {
            startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
        }
        step(start, 2, "Доступ к уведомлениям", "Система отдаёт приложению список плееров (Spotify и других). Сами уведомления не читаются.", "Открыть настройку",
            { listenerOn() }) {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        step(start, 3, "Специальные возможности", "Ставит остров вплотную к камере и принимает нажатия на нём. Содержимое экрана не читается.", "Открыть настройку",
            { a11yOn() }) {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        }
        start.addView(hint("Если переключатель серый: Настройки → Приложения → Music Island → ⋮ → «Разрешить ограниченные настройки». Так Android защищает от приложений не из магазина."))
        start.addView(heading("Чтобы остров не пропадал", "На Xiaomi система любит выгружать приложения из памяти."))
        step(start, 0, "Без ограничений по батарее", "Музыка и остров не будут засыпать при выключенном экране.", "Открыть настройку",
            { (getSystemService(POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(packageName) }) { openBattery() }
        step(start, 0, "Автозапуск", "Остров запустится сам после перезагрузки телефона.", "Открыть настройку", null) {
            openMiui("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")
        }
        step(start, 0, "Окна в фоне", "Разрешения → «Другие разрешения» → «Всплывающие окна, когда работает в фоне».", "Открыть настройку", null) { openPermEditor() }
        start.addView(hint("В «Недавних» потяните карточку Music Island вниз и нажмите замок: тогда «очистка памяти» её не закроет."))

        // Остров: положение с живым предпросмотром
        pages[1].addView(heading("Остров", null))
        pages[1].addView(islandCard())
        pages[1].addView(card().apply {
            addView(presetButton("Стиль и визуализатор"){IslandHost.command("studio:look")})
            addView(presetButton("Скрывать в приложениях"){hiddenPicker()})
            addView(hint("Для исключений включите службу острова в специальных возможностях. Она определяет активное приложение по имени пакета без чтения содержимого экрана."))
        })

        // Плеер: уведомление, плитка, виджет
        pages[2].addView(heading("Плеер", null))
        pages[2].addView(playerCard())
        pages[2].addView(card().apply {
            addView(presetButton("Большой плеер"){IslandHost.command("full")})
            addView(presetButton("Music Island Connect"){IslandHost.command("studio:link")})
            addView(presetButton("Узнать песню рядом"){startActivity(android.content.Intent(this@MainActivity,SongActivity::class.java))})
            addView(presetButton("Мои итоги"){IslandHost.command("stats")})
        })
        pages[2].addView(heading("Плитка и виджет", null))
        pages[2].addView(card().apply {
            addView(text("Плитка «Остров» в быстрых настройках включает и прячет остров: потяните шторку вниз, нажмите карандаш и перетащите плитку наверх.", 13f, dim))
            addView(text("Виджет с кнопками плеера: долгое нажатие на рабочем столе → Виджеты → Music Island.", 13f, dim).apply { setPadding(0, dp(10), 0, 0) })
        })

        // Last.fm
        pages[3].addView(heading("Last.fm", "Прослушанные песни отправляются в вашу историю на Last.fm (скробблинг). Работает и для острова, и для других плееров."))
        pages[3].addView(lastFmCard())

        showTab(Prefs.of(this).getInt("tab", 0), pages)
    }

    private var tabViews: List<TextView> = emptyList()

    private fun tabBar(names: Array<String>, pages: List<LinearLayout>): View {
        val bar = LinearLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(18) }
            background = GradientDrawable().apply { setColor(card); cornerRadius = dp(22).toFloat() }
            setPadding(dp(4), dp(4), dp(4), dp(4))
        }
        tabViews = names.mapIndexed { i, n ->
            text(n, 13f, Color.WHITE, bold = true).apply {
                gravity = Gravity.CENTER
                layoutParams = LinearLayout.LayoutParams(0, dp(38), 1f)
                isClickable = true
                setOnClickListener { showTab(i, pages) }
            }
        }
        tabViews.forEach { bar.addView(it) }
        return bar
    }

    private fun showTab(i: Int, pages: List<LinearLayout>) {
        pages.forEachIndexed { k, p -> p.visibility = if (k == i) View.VISIBLE else View.GONE }
        tabViews.forEachIndexed { k, t ->
            t.setTextColor(if (k == i) Color.WHITE else dim)
            t.background = if (k == i) GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, intArrayOf(0xFF6D3BD8.toInt(), 0xFFC2398F.toInt())).apply { cornerRadius = dp(18).toFloat() } else null
        }
        Prefs.of(this).edit().putInt("tab", i).apply()
    }

    private fun hiddenPicker(){
        val launch=android.content.Intent(android.content.Intent.ACTION_MAIN).addCategory(android.content.Intent.CATEGORY_LAUNCHER)
        val all=packageManager.queryIntentActivities(launch,0).map{it.activityInfo.packageName to it.loadLabel(packageManager).toString()}
            .filter{it.first!=packageName}.distinctBy{it.first}.sortedBy{it.second.lowercase()}
        val hidden=Prefs.of(this).getStringSet("hiddenApps",emptySet()).orEmpty().toMutableSet()
        android.app.AlertDialog.Builder(this).setTitle("Скрывать остров")
            .setMultiChoiceItems(all.map{it.second}.toTypedArray(),BooleanArray(all.size){all[it].first in hidden}){_,i,on->
                if(on)hidden.add(all[i].first)else hidden.remove(all[i].first)
            }.setNegativeButton("Отмена",null).setPositiveButton("Готово"){_,_->
                Prefs.of(this).edit().putStringSet("hiddenApps",hidden).apply()
                IslandHost.foreground(packageName)
            }.show()
    }

    private fun playerCard(): View {
        val box = card()
        box.addView(Switch(this).apply {
            text = "Плеер в шторке и на экране блокировки"
            setTextColor(Color.WHITE); setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            isChecked = Prefs.mediaNotification(this@MainActivity)
            setOnCheckedChangeListener { _, on -> Prefs.of(this@MainActivity).edit().putBoolean(Prefs.MEDIA_NOTIF, on).apply(); PlaybackService.refresh() }
        })
        box.addView(text("Выключите, если остров Xiaomi дублирует музыку. Кнопки на экране блокировки пропадут, наушники работают.", 12f, 0xFF7E7596.toInt()).apply { setPadding(0, dp(4), 0, 0) })
        return box
    }

    /** Схема верха экрана: вырез камеры и пилюля острова там, где она стоит сейчас. */
    private fun preview() = object : View(this) {
        private val p = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
        override fun onDraw(c: android.graphics.Canvas) {
            val d = resources.displayMetrics.density
            val screenW = resources.displayMetrics.widthPixels.toFloat()
            val k = width / screenW
            p.color = 0xFF241B3C.toInt(); c.drawRoundRect(0f, 0f, width.toFloat(), height.toFloat(), dp(16).toFloat(), dp(16).toFloat(), p)
            val cut = if (android.os.Build.VERSION.SDK_INT >= 28) window.decorView.rootWindowInsets?.displayCutout?.boundingRects?.firstOrNull { it.top <= 2 } else null
            p.color = 0xFF000000.toInt()
            if (cut != null) c.drawOval(cut.left * k, cut.top * k, cut.right * k, cut.bottom * k, p)
            else c.drawCircle(width / 2f, 10f * d * k + dp(4), 5f * d * k + dp(2), p)
            val z = minOf(1f, (screenW / d - 16f) / 460f)
            val w = 240f * z * d * k; val h = 38f * z * d * k
            val cx = width / 2f + Prefs.x(this@MainActivity) * d * k
            val top = Prefs.top(this@MainActivity) * d * k
            p.color = 0xFF000000.toInt(); p.setShadowLayer(dp(3).toFloat(), 0f, 0f, 0x88C2398F.toInt())
            c.drawRoundRect(cx - w / 2, top, cx + w / 2, top + h, h / 2, h / 2, p)
            p.clearShadowLayer()
            p.color = 0xFFFFFFFF.toInt(); p.textSize = h * 0.42f; p.textAlign = android.graphics.Paint.Align.CENTER
            c.drawText("Music Island", cx, top + h * 0.64f, p)
        }
    }

    override fun onResume() {
        super.onResume()
        // уведомление-плеер для фонового воспроизведения
        if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED)
            requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), 1)
        refresh()
    }

    private fun listenerOn() = Settings.Secure.getString(contentResolver, "enabled_notification_listeners")
        ?.contains(ComponentName(this, MediaListener::class.java).flattenToString()) == true

    private fun a11yOn() = Settings.Secure.getString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES)
        ?.contains(ComponentName(this, IslandAccessibility::class.java).flattenToString()) == true

    private fun refresh() {
        for (s in steps) {
            val state = s.ok
            val ok = state()
            s.chip.text = if (ok) "Включено" else "Нужно включить"
            s.chip.setTextColor(if (ok) good else warn)
            s.chip.background = pill(if (ok) 0x225EE0A0 else 0x22FFB454)
            s.action.text = if (ok) "Изменить" else "Открыть настройку"
            s.action.alpha = if (ok) 0.6f else 1f
        }
        val need = listOf(Settings.canDrawOverlays(this), listenerOn(), a11yOn()).count { !it }
        if (need == 0) {
            heroTitle.text = "Всё готово"
            heroText.text = "Остров работает. Включите музыку в Яндекс Музыке, YouTube или SoundCloud прямо в острове — или в любом плеере."
        } else {
            heroTitle.text = "Осталось шагов: $need"
            heroText.text = "Включите разрешения ниже, и остров появится у камеры."
        }
    }

    // ---------- блоки ----------

    private fun hero(): View {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(22))
            background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(0xFF3B1180.toInt(), 0xFF8B1FA8.toInt(), 0xFFE0457B.toInt())).apply { cornerRadius = dp(28).toFloat() }
        }
        val row = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
        row.addView(ImageView(this).apply { setImageDrawable(getDrawable(R.mipmap.ic_launcher)); layoutParams = LinearLayout.LayoutParams(dp(56), dp(56)) })
        val names = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(14), 0, 0, 0) }
        names.addView(text("Music Island", 24f, Color.WHITE, bold = true))
        names.addView(text("Динамический остров для вашей музыки", 13f, 0xCCFFFFFF.toInt()))
        row.addView(names)
        box.addView(row)

        // «пилюля» состояния в духе самого острова
        val pillBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(14), dp(18), dp(14))
            background = GradientDrawable().apply { setColor(0xFF000000.toInt()); cornerRadius = dp(22).toFloat() }
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(18) }
        }
        heroTitle = text("", 17f, Color.WHITE, bold = true)
        heroText = text("", 13f, dim).apply { setPadding(0, dp(4), 0, 0) }
        pillBox.addView(heroTitle); pillBox.addView(heroText)
        box.addView(pillBox)
        return box
    }

    private fun heading(t: String, sub: String?): View {
        val b = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(24); bottomMargin = dp(10) }; setPadding(dp(4), 0, dp(4), 0) }
        b.addView(text(t, 20f, Color.WHITE, bold = true))
        if (sub != null) b.addView(text(sub, 13f, dim).apply { setPadding(0, dp(3), 0, 0) })
        return b
    }

    private fun hint(t: String) = text(t, 12f, 0xFF7E7596.toInt()).apply {
        layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(8) }
        setPadding(dp(6), 0, dp(6), 0)
    }

    private fun step(parent: LinearLayout, n: Int, title: String, desc: String, actionText: String, ok: (() -> Boolean)?, onClick: () -> Unit) {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(14))
            background = GradientDrawable().apply { setColor(card); cornerRadius = dp(20).toFloat() }
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(8) }
        }
        val head = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
        if (n > 0) {
            head.addView(text(n.toString(), 13f, Color.WHITE, bold = true).apply {
                gravity = Gravity.CENTER
                background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(0xFF6D3BD8.toInt()) }
                layoutParams = LinearLayout.LayoutParams(dp(26), dp(26)).apply { rightMargin = dp(10) }
            })
        }
        head.addView(text(title, 15f, Color.WHITE, bold = true).apply { layoutParams = LinearLayout.LayoutParams(0, -2, 1f) })
        val chip = text("", 11f, good, bold = true).apply { setPadding(dp(10), dp(4), dp(10), dp(4)) }
        head.addView(chip)
        box.addView(head)
        box.addView(text(desc, 13f, dim).apply { setPadding(0, dp(8), 0, dp(10)) })
        val action = text(actionText, 14f, Color.WHITE, bold = true).apply {
            gravity = Gravity.CENTER
            background = GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, intArrayOf(0xFF6D3BD8.toInt(), 0xFFC2398F.toInt())).apply { cornerRadius = dp(16).toFloat() }
            layoutParams = LinearLayout.LayoutParams(-1, dp(44))
            isClickable = true
            setOnClickListener { onClick() }
        }
        box.addView(action)
        parent.addView(box)
        steps.add(Step(chip, action, ok ?: { true }, title).also { if (ok == null) chip.visibility = View.GONE })
    }

    private fun islandCard(): View {
        val box = card()
        previewView = preview().apply { layoutParams = LinearLayout.LayoutParams(-1, dp(64)).apply { bottomMargin = dp(12) } }
        box.addView(previewView)
        val row = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
        row.addView(text("Показывать остров", 15f, Color.WHITE, bold = true).apply { layoutParams = LinearLayout.LayoutParams(0, -2, 1f) })
        row.addView(Switch(this).apply {
            isChecked = Prefs.enabled(this@MainActivity)
            setOnCheckedChangeListener { _, on -> Prefs.of(this@MainActivity).edit().putBoolean(Prefs.ENABLED, on).apply() }
        })
        box.addView(row)

        box.addView(Switch(this).apply {
            text = "Прятать в полноэкранных приложениях"
            setTextColor(Color.WHITE); setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            isChecked = Prefs.hideFullscreen(this@MainActivity)
            setPadding(0, dp(14), 0, 0)
            setOnCheckedChangeListener { _, on -> Prefs.of(this@MainActivity).edit().putBoolean(Prefs.HIDE_FS, on).apply() }
        })
        box.addView(text("Видео на весь экран, игры и альбомная ориентация: остров исчезает и возвращается сам.", 12f, 0xFF7E7596.toInt()).apply { setPadding(0, dp(4), 0, 0) })

        val top = Prefs.top(this)
        topLabel = text("Отступ от верха экрана: $top dp", 13f, dim).apply { setPadding(0, dp(14), 0, 0) }
        box.addView(topLabel)
        topBar = SeekBar(this).apply {
            max = 300; progress = top
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(s: SeekBar, p: Int, fromUser: Boolean) {
                    topLabel.text = "Отступ от верха экрана: $p dp"
                    if (fromUser) { Prefs.of(this@MainActivity).edit().putInt(Prefs.TOP, p).apply(); previewView.invalidate() }
                }
                override fun onStartTrackingTouch(s: SeekBar) {}
                override fun onStopTrackingTouch(s: SeekBar) {}
            })
        }
        box.addView(topBar)
        val x = Prefs.x(this)
        xLabel = text("Сдвиг вбок: $x dp", 13f, dim).apply { setPadding(0, dp(10), 0, 0) }
        box.addView(xLabel)
        xBar = SeekBar(this).apply {
            max = 400; progress = x + 200
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(s: SeekBar, p: Int, fromUser: Boolean) {
                    xLabel.text = "Сдвиг вбок: ${p - 200} dp"
                    if (fromUser) { Prefs.of(this@MainActivity).edit().putInt(Prefs.X, p - 200).apply(); previewView.invalidate() }
                }
                override fun onStartTrackingTouch(s: SeekBar) {}
                override fun onStopTrackingTouch(s: SeekBar) {}
            })
        }
        box.addView(xBar)

        val presets = LinearLayout(this).apply { layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(12) } }
        presets.addView(presetButton("По центру") { place(0, 8) })
        presets.addView(presetButton("На уровне камеры") { placeAtCutout(false) })
        presets.addView(presetButton("Под камерой") { placeAtCutout(true) })
        box.addView(presets)
        box.addView(text("«На уровне камеры» ставит остров вплотную к вырезу, «Под камерой» — сразу под ним. Остальное подгоните ползунками.", 12f, 0xFF7E7596.toInt()).apply { setPadding(0, dp(8), 0, dp(12)) })
        box.addView(text("Показать пример (тестовый трек)", 14f, Color.WHITE, bold = true).apply {
            gravity = Gravity.CENTER
            background = pill(0x22FFFFFF).apply { cornerRadius = dp(16).toFloat() }
            layoutParams = LinearLayout.LayoutParams(-1, dp(44))
            isClickable = true
            setOnClickListener { DemoSession.start(this@MainActivity) }
        })
        return box
    }

    private lateinit var previewView: View
    private lateinit var topLabel: TextView
    private lateinit var topBar: SeekBar
    private lateinit var xLabel: TextView
    private lateinit var xBar: SeekBar

    private fun card() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(14), dp(16), dp(16))
        background = GradientDrawable().apply { setColor(card); cornerRadius = dp(20).toFloat() }
    }

    private fun presetButton(label: String, onClick: () -> Unit) = text(label, 12f, Color.WHITE, bold = true).apply {
        gravity = Gravity.CENTER
        background = pill(0x22FFFFFF).apply { cornerRadius = dp(14).toFloat() }
        layoutParams = LinearLayout.LayoutParams(0, dp(40), 1f).apply { rightMargin = dp(6) }
        isClickable = true
        setOnClickListener { onClick() }
    }

    /** Ставит остров: [x] — сдвиг от центра, [top] — отступ сверху, оба в dp. */
    private fun place(x: Int, top: Int) {
        val t = top.coerceIn(0, 300)
        Prefs.of(this).edit().putInt(Prefs.X, x).putInt(Prefs.TOP, t).apply()
        topBar.progress = t; xBar.progress = (x + 200).coerceIn(0, 400)
        topLabel.text = "Отступ от верха экрана: $t dp"; xLabel.text = "Сдвиг вбок: $x dp"
        previewView.invalidate()
    }

    private fun placeAtCutout(below: Boolean) {
        val cut = if (android.os.Build.VERSION.SDK_INT >= 28) window.decorView.rootWindowInsets?.displayCutout?.boundingRects?.firstOrNull { it.top <= 2 } else null
        if (cut == null) { Toast.makeText(this, "Вырез камеры не найден: подгоните положение вручную", Toast.LENGTH_LONG).show(); return }
        val d = resources.displayMetrics.density
        val widthDp = resources.displayMetrics.widthPixels / d
        val z = minOf(1f, (widthDp - 16f) / 460f)
        val x = Math.round((cut.exactCenterX() - resources.displayMetrics.widthPixels / 2f) / d)
        val top = if (below) cut.bottom / d + 4f else cut.exactCenterY() / d - 19f * z // свёрнутый остров высотой 38 css-px по центру выреза
        place(x, Math.round(top))
    }

    private fun lastFmCard(): View {
        val box = card()
        val status = text("", 13f, dim)
        fun field(hint: String, password: Boolean = false) = android.widget.EditText(this).apply {
            this.hint = hint
            setHintTextColor(0xFF7E7596.toInt()); setTextColor(Color.WHITE); setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            setSingleLine()
            inputType = android.text.InputType.TYPE_CLASS_TEXT or (if (password) android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD else android.text.InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD)
            background = pill(0x22FFFFFF).apply { cornerRadius = dp(12).toFloat() }
            setPadding(dp(12), 0, dp(12), 0)
            layoutParams = LinearLayout.LayoutParams(-1, dp(44)).apply { topMargin = dp(8) }
        }
        val key = field("Ключ API"); val secret = field("Секрет (Shared secret)"); val user = field("Логин Last.fm"); val pass = field("Пароль Last.fm", true)
        val link = text("Создать ключ API: last.fm/api/account/create", 13f, 0xFF9C7BFF.toInt(), bold = true).apply {
            setPadding(0, dp(10), 0, 0); isClickable = true
            setOnClickListener { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://www.last.fm/api/account/create"))) }
        }
        val login = text("Войти", 14f, Color.WHITE, bold = true).apply {
            gravity = Gravity.CENTER
            background = GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, intArrayOf(0xFF6D3BD8.toInt(), 0xFFC2398F.toInt())).apply { cornerRadius = dp(16).toFloat() }
            layoutParams = LinearLayout.LayoutParams(-1, dp(44)).apply { topMargin = dp(12) }
            isClickable = true
        }
        val fields = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        fields.addView(link); fields.addView(key); fields.addView(secret); fields.addView(user); fields.addView(pass)

        fun sync() {
            val u = Scrobbler.user(this)
            status.text = if (u != null) "Подключено: $u" else "Не подключено"
            status.setTextColor(if (u != null) good else dim)
            fields.visibility = if (u != null) View.GONE else View.VISIBLE
            login.text = if (u != null) "Выйти" else "Войти"
        }
        login.setOnClickListener {
            if (Scrobbler.user(this) != null) { Scrobbler.logout(this); sync(); return@setOnClickListener }
            val k = key.text.toString().trim(); val sc = secret.text.toString().trim(); val u = user.text.toString().trim(); val p = pass.text.toString()
            if (k.isEmpty() || sc.isEmpty() || u.isEmpty() || p.isEmpty()) { Toast.makeText(this, "Заполните все четыре поля", Toast.LENGTH_SHORT).show(); return@setOnClickListener }
            login.isEnabled = false; status.text = "Входим…"
            Thread {
                val err = Scrobbler.login(this, k, sc, u, p)
                runOnUiThread {
                    login.isEnabled = true
                    if (err != null) { status.text = err; status.setTextColor(warn) } else { pass.setText(""); sync() }
                }
            }.start()
        }
        box.addView(status); box.addView(fields); box.addView(login)
        sync()
        return box
    }

    // ---------- Xiaomi ----------

    private fun openMiui(pkg: String, cls: String, extras: Intent.() -> Unit = {}) {
        try {
            startActivity(Intent().setComponent(ComponentName(pkg, cls)).apply(extras))
        } catch (_: Exception) {
            appDetails()
        }
    }

    private fun openBattery() {
        try {
            startActivity(Intent("miui.intent.action.HIDDEN_APPS_CONFIG_ACTIVITY").putExtra("package_name", packageName).putExtra("package_label", getString(R.string.app_name)))
            return
        } catch (_: Exception) {}
        try {
            startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
        } catch (_: Exception) { appDetails() }
    }

    private fun openPermEditor() {
        try {
            startActivity(Intent("miui.intent.action.APP_PERM_EDITOR").setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.PermissionsEditorActivity").putExtra("extra_pkgname", packageName))
        } catch (_: Exception) { appDetails() }
    }

    private fun appDetails() {
        Toast.makeText(this, "Откройте «Разрешения» вручную в настройках приложения", Toast.LENGTH_LONG).show()
        startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
    }

    // ---------- элементы ----------

    private fun pill(color: Int) = GradientDrawable().apply { setColor(color); cornerRadius = dp(20).toFloat() }

    private fun text(t: String, sp: Float, color: Int, bold: Boolean = false) = TextView(this).apply {
        text = t; setTextColor(color); setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
        if (bold) typeface = Typeface.DEFAULT_BOLD
        layoutParams = ViewGroup.LayoutParams(-2, -2)
    }
}
