package com.luviel.musicisland

import android.content.res.ColorStateList
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.text.InputFilter
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** Один экран для настройки, прослушивания, результата и повторной попытки. */
internal class SongPanel(private val activity: SongActivity) {
    private val accent = 0xFFD4C8FF.toInt()
    private val text = 0xFFF7F5FF.toInt()
    private val dim = 0xFFBDBCD3.toInt()
    private val surface = 0xFF242334.toInt()
    private val dark = 0xFF111119.toInt()
    private fun dp(value: Int) = (value * activity.resources.displayMetrics.density + .5f).toInt()
    private fun layout(width: Int = -1, height: Int = -2, top: Int = 0) =
        LinearLayout.LayoutParams(width, height).apply { topMargin = dp(top) }
    private fun shape(color: Int, radius: Int) = GradientDrawable().apply {
        cornerRadius = dp(radius).toFloat()
        setColor(color)
    }
    private fun label(value: String, size: Int, color: Int = text, bold: Boolean = false) =
        TextView(activity).apply {
            text = value
            textSize = size.toFloat()
            gravity = Gravity.CENTER
            setTextColor(color)
            if (bold) typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            includeFontPadding = false
            setLineSpacing(dp(2).toFloat(), 1f)
        }
    private val content = LinearLayout(activity).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        setPadding(dp(22), dp(12), dp(22), dp(24))
        isFocusableInTouchMode = true
    }
    val orb = SongOrb(activity)
    val title = label("",26,text,true).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
    val description = label("",15,dim)

    init {
        val root = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(0xFF191827.toInt(), dark, 0xFF151420.toInt()))
        }
        val header = LinearLayout(activity).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(14),dp(10),dp(14),dp(6))
        }
        val close = ImageButton(activity).apply {
            contentDescription = "Закрыть"
            setImageResource(R.drawable.ic_down)
            background = RippleDrawable(ColorStateList.valueOf(0x33FFFFFF),shape(surface,24),null)
            setOnClickListener { activity.finish() }
        }
        header.addView(close,layout(dp(46),dp(46)))
        header.addView(label("Узнать песню рядом",17,text,true),layout(0).apply { weight=1f })
        header.addView(View(activity),layout(dp(46),1))
        root.addView(header,layout())
        val center = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            addView(content,layout(minOf(dp(470),activity.resources.displayMetrics.widthPixels)))
        }
        val scroll = ScrollView(activity).apply {
            isFillViewport = true
            isVerticalScrollBarEnabled = false
            addView(center)
        }
        root.addView(scroll,layout(-1,0).apply { weight=1f })
        activity.window.statusBarColor = 0xFF191827.toInt()
        activity.window.navigationBarColor = 0xFF151420.toInt()
        activity.setContentView(root)
    }
    fun show(heading: String, hint: String, compact: Boolean = false) {
        content.removeAllViews()
        orb.reset()
        title.text = heading
        description.text = hint
        content.addView(orb,layout(-1,dp(if(compact) 134 else 224)))
        content.addView(title,layout(top=10))
        content.addView(description,layout(top=9))
        content.requestFocus()
    }
    fun input(save: () -> Unit): EditText {
        val field = EditText(activity).apply {
            setSingleLine()
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            imeOptions = EditorInfo.IME_ACTION_DONE or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
            filters = arrayOf(InputFilter.LengthFilter(201))
            importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
            isSaveEnabled = false
            hint = "Код AudD"
            setHintTextColor(dim)
            setTextColor(0xFFF7F5FF.toInt())
            textSize = 17f
            setPadding(dp(17),dp(15),dp(17),dp(15))
            background = shape(surface,17).apply { setStroke(dp(1),0x665F597E) }
            setOnEditorActionListener { _, action, _ ->
                if (action == EditorInfo.IME_ACTION_DONE) { save(); true } else false
            }
        }
        content.addView(field,layout(top=22))
        return field
    }
    fun action(caption: String, primary: Boolean = false, danger: Boolean = false, click: () -> Unit) {
        val color = when { primary -> dark; danger -> 0xFFFFADB8.toInt(); else -> accent }
        val button = android.widget.Button(activity).apply {
            text = caption
            isAllCaps = false
            textSize = if(primary) 17f else 15f
            setTextColor(color)
            typeface = Typeface.create("sans-serif-medium",Typeface.NORMAL)
            minHeight = dp(if (primary) 56 else 48)
            setPadding(dp(14),dp(10),dp(14),dp(10))
            stateListAnimator = null
            background = RippleDrawable(ColorStateList.valueOf(0x335C5393),
                shape(if (primary) accent else surface,18),null)
            setOnClickListener { click() }
        }
        content.addView(button,layout(top=if(primary) 22 else 9))
    }
    fun note(value: String, click: (() -> Unit)? = null) {
        val view = label(value,14,if(click == null) dim else accent)
        if (click != null) {
            view.minHeight = dp(48)
            view.setOnClickListener { click() }
        }
        content.addView(view,layout(top=if(click == null) 14 else 4))
    }
}
