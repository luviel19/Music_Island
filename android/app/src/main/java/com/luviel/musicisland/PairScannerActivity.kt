package com.luviel.musicisland

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import com.google.zxing.BarcodeFormat
import com.journeyapps.barcodescanner.BarcodeView
import com.journeyapps.barcodescanner.CameraPreview
import com.journeyapps.barcodescanner.DefaultDecoderFactory
import com.journeyapps.barcodescanner.Size
import com.journeyapps.barcodescanner.ViewfinderView

/** Only accepts Music Island pairing data. Frames stay on the phone. */
class PairScannerActivity : Activity() {
    private lateinit var preview: BarcodeView
    private lateinit var hint: TextView
    private var requested = false
    private var started = false
    private var accepted = false

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val metrics = resources.displayMetrics
        fun dp(n: Int) = (n * metrics.density + .5f).toInt()
        val edge = (minOf(metrics.widthPixels, metrics.heightPixels) * .74f).toInt()
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setBackgroundColor(Color.rgb(17, 16, 25))
            setPadding(0, dp(18), 0, dp(18))
        }
        fun label(value: String, size: Float) = TextView(this).apply {
            text = value
            textSize = size
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            setPadding(dp(20), dp(6), dp(20), dp(6))
        }
        content.addView(label("Сканировать QR-код", 23f).apply { setTypeface(typeface, Typeface.BOLD) })
        hint = label("Наведи камеру на QR-код в пульте Music Island на ПК", 16f).apply {
            setTextColor(Color.rgb(210, 206, 232))
            minLines = 2
        }
        content.addView(hint)
        preview = BarcodeView(this).apply {
            decoderFactory = DefaultDecoderFactory(listOf(BarcodeFormat.QR_CODE))
            framingRectSize = Size(edge, edge)
            addStateListener(object : CameraPreview.StateListener {
                override fun previewSized() {}
                override fun previewStarted() {}
                override fun previewStopped() {}
                override fun cameraClosed() {}
                override fun cameraError(error: Exception) {
                    hint.text = "Не удалось открыть камеру. Закрой другие приложения с камерой или введи код вручную."
                }
            })
        }
        val overlay = ViewfinderView(this, null).apply {
            setCameraPreview(preview)
            setMaskColor(0xa0111019.toInt())
            setLaserVisibility(false)
        }
        val frame = FrameLayout(this).apply {
            addView(preview, -1, -1)
            addView(overlay, -1, -1)
        }
        content.addView(frame, LinearLayout.LayoutParams(-1, 0, 1f).apply { setMargins(0, dp(14), 0, dp(14)) })
        content.addView(Button(this).apply {
            text = "Ввести код вручную"
            isAllCaps = false
            textSize = 16f
            setTextColor(Color.rgb(20, 17, 38))
            background = GradientDrawable().apply {
                cornerRadius = dp(26).toFloat()
                setColor(Color.rgb(222, 216, 255))
            }
            setOnClickListener { finish() }
        }, LinearLayout.LayoutParams(-1, dp(52)).apply { setMargins(dp(22), 0, dp(22), 0) })
        setContentView(content)
    }

    override fun onStart() {
        super.onStart()
        IslandHost.suspend(true)
    }

    override fun onResume() {
        super.onResume()
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) start()
        else if (!requested) {
            requested = true
            requestPermissions(arrayOf(Manifest.permission.CAMERA), 1)
        }
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code != 1) return
        if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED) start()
        else hint.text = "Камера недоступна. Введи 8 цифр с ПК или разреши доступ к камере в настройках Android."
    }

    private fun start() {
        if (started || isFinishing || accepted) return
        started = true
        preview.decodeContinuous { result ->
            if (accepted || !started || isFinishing) return@decodeContinuous
            val raw = result.text?.trim().orEmpty()
            val cloud = Connect.cloudCode(raw)
            if (cloud == null && (raw.length > 512 || runCatching { Connect.parse(raw) }.isFailure)) {
                hint.text = "Это другой QR-код. На ПК открой «Устройства» → «Пульт» → «Показать код»."
                return@decodeContinuous
            }
            accepted = true
            preview.stopDecoding()
            if (cloud != null) Connect.invite(this, cloud)
            else startActivity(Intent(this, PairActivity::class.java).setData(Uri.parse(raw)))
            finish()
        }
        preview.resume()
    }

    override fun onPause() {
        if (started) preview.pause()
        started = false
        super.onPause()
    }

    override fun onStop() {
        IslandHost.suspend(false)
        super.onStop()
    }
}
