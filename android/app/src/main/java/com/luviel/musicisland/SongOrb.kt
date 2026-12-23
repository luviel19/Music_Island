package com.luviel.musicisland

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import android.os.SystemClock
import android.view.View
import kotlin.math.min
import kotlin.math.sin

/** Кольцо отсчитывает длительность записи. Высота полосок следует за уровнем микрофона. */
internal class SongOrb(context: Context) : View(context) {
    private val ink = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeCap = Paint.Cap.ROUND }
    private val halo = RadialGradient(0f,0f,114f,intArrayOf(0x885B52AE.toInt(),0x00352879),null,Shader.TileMode.CLAMP)
    private val disc = LinearGradient(-60f,-62f,57f,58f,0xFFE6DFFF.toInt(),0xFF9680FA.toInt(),Shader.TileMode.CLAMP)
    private val bars = floatArrayOf(6f,12f,19f,11f,24f,16f,8f)
    private var start = 0L
    private var intensity = 0f
    private var target = 0f
    private var searching = false
    private var moving = false

    fun reset() {
        start = 0L
        searching = false
        moving = false
        target = 0f
        intensity = 0f
        invalidate()
    }
    fun listen() {
        start = SystemClock.elapsedRealtime()
        moving = ValueAnimator.areAnimatorsEnabled()
        invalidate()
    }
    fun level(value: Int) {
        target = min(1f, kotlin.math.sqrt(value.coerceAtLeast(0) / 14000f))
        if (!moving) invalidate()
    }
    fun search() {
        searching = true
        moving = ValueAnimator.areAnimatorsEnabled()
        start = SystemClock.elapsedRealtime()
        invalidate()
    }
    override fun onDraw(canvas: Canvas) {
        val scale = min(width, height) / 224f
        val time = if (start == 0L) 0f else (SystemClock.elapsedRealtime() - start).toFloat()
        canvas.translate(width/2f, height/2f)
        canvas.scale(scale,scale)
        ink.style = Paint.Style.FILL
        ink.shader = halo
        canvas.drawCircle(0f,0f,114f,ink)
        ink.shader = null
        ink.style = Paint.Style.STROKE
        ink.strokeWidth = 1f
        ink.color = 0x306C68AD
        canvas.drawCircle(0f,0f,97f,ink)
        ink.color = 0x3FDAD2FF
        ink.strokeWidth = 3f
        canvas.drawCircle(0f,0f,79f,ink)
        if (start != 0L) {
            ink.color = 0xFFE0D7FF.toInt()
            canvas.drawArc(-79f,-79f,79f,79f,if(searching && moving) time * .24f else -90f,
                if(searching) 95f else (time * 360f / SongActivity.SAMPLE_MS).coerceIn(0f,360f),false,ink)
        }
        ink.style = Paint.Style.FILL
        ink.shader = disc
        canvas.drawCircle(0f,0f,68f,ink)
        ink.shader = null
        ink.strokeWidth = 6.6f
        ink.color = 0xFF22193C.toInt()
        intensity += (target - intensity) * .22f
        for(i in bars.indices) {
            val x = (i-3) * 11f
            val h = if (!moving) bars[i] else bars[i] * (.76f + (if(searching) .5f else intensity) *
                    (.72f + .46f * sin(time / 116f + i * 1.7f)))
            canvas.drawLine(x,-h,x,h,ink)
        }
        if (moving) postInvalidateOnAnimation()
    }
}
