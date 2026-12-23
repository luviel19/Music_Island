package com.luviel.musicisland

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.media.MediaRecorder
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.Toast
import java.io.File
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

class SongActivity : Activity() {
    companion object {
        const val SAMPLE_MS = 8_000L
        private const val REQUEST_MIC = 18
        private val validCode = Regex("[a-zA-Z0-9._-]{4,200}")
    }
    private lateinit var panel: SongPanel
    private var recorder: MediaRecorder? = null
    private var sample: File? = null
    private var hasCode = false
    private val handler = Handler(Looper.getMainLooper())
    @Volatile private var operation = 0
    @Volatile private var connection: HttpsURLConnection? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        panel = SongPanel(this)
        hasCode = Secrets.get(this,"audd")?.matches(validCode) == true
        ready()
    }

    override fun onStart() {
        super.onStart()
        IslandHost.suspend(true)
    }
    override fun onStop() {
        IslandHost.suspend(false)
        super.onStop()
    }

    private fun ready() {
        if (!hasCode) { settings(); return }
        panel.show("Что за песня?", "Поднесите телефон ближе к музыке.")
        panel.action("Слушать 8 секунд", primary = true) { requestMic() }
        panel.note("По нажатию фрагмент с микрофона отправится в AudD. Запись на телефоне будет удалена.")
        google()
        panel.note("Управление кодом AudD") { settings() }
    }

    private fun settings(confirm: Boolean = false) {
        if (confirm) {
            panel.show("Удалить код?", "Чтобы снова искать через AudD, понадобится ввести код.", true)
            panel.action("Оставить код", primary = true) { ready() }
            panel.action("Удалить с устройства", danger = true) {
                Secrets.put(this, "audd", null)
                hasCode = false
                ready()
            }
            return
        }
        panel.show(if(hasCode) "Сменить код" else "Настройка AudD",
            if (hasCode) "Введите новый код. Текущий останется активным до сохранения."
            else "Введите API-токен AudD один раз. Он сохранится в зашифрованном виде на этом устройстве.", true)
        lateinit var field: EditText
        fun save() {
            val value = field.text.toString().trim()
            if (!validCode.matches(value)) {
                field.error = "Проверьте код AudD"
                field.requestFocus()
                return
            }
            if (runCatching { Secrets.put(this, "audd", value) }.isFailure) {
                field.error = "Код не удалось сохранить. Повторите попытку."
                return
            }
            hasCode = true
            getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(field.windowToken,0)
            field.text.clear()
            ready()
        }
        field = panel.input(::save)
        panel.action("Сохранить код", primary = true, click = ::save)
        if (hasCode) {
            panel.action("Отмена") { ready() }
            panel.note("Удалить сохранённый код") { settings(true) }
        } else {
            panel.note("Получить код AudD") {
                runCatching { startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://dashboard.audd.io/"))) }
                    .onFailure { toast("Откройте dashboard.audd.io в браузере") }
            }
            google()
        }
    }

    private fun toast(value: String) = Toast.makeText(this,value,Toast.LENGTH_LONG).show()
    private fun google() {
        panel.action("Поиск через Google") {
            runCatching {
                startActivity(Intent("com.google.android.googlequicksearchbox.MUSIC_SEARCH")
                    .setPackage("com.google.android.googlequicksearchbox"))
                finish()
            }.onFailure { toast("Поиск музыки Google на устройстве недоступен") }
        }
    }
    private fun requestMic() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) listen()
        else requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_MIC)
    }
    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code != REQUEST_MIC || isFinishing) return
        if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED) listen()
        else {
            panel.show("Нужен микрофон", "Разрешите доступ к микрофону для распознавания музыки.")
            panel.action("Повторить", primary = true) { requestMic() }
            panel.action("Настройки приложения") {
                startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    android.net.Uri.parse("package:$packageName")))
            }
            google()
        }
    }

    @Suppress("DEPRECATION")
    private fun listen() {
        if (recorder != null) return
        try {
            val file = File.createTempFile("mic-", ".m4a", cacheDir)
            sample = file
            val mic = if (android.os.Build.VERSION.SDK_INT >= 31) MediaRecorder(this) else MediaRecorder()
            recorder = mic
            mic.setAudioSource(MediaRecorder.AudioSource.MIC)
            mic.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            mic.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            mic.setAudioSamplingRate(44100)
            mic.setAudioEncodingBitRate(96000)
            mic.setOutputFile(file.absolutePath)
            mic.prepare()
            mic.start()
            val started = SystemClock.elapsedRealtime()
            panel.show("Слушаю…", "Осталось 8 с")
            panel.orb.listen()
            panel.action("Отменить") { cancel(); ready() }
            handler.post(object: Runnable {
                var last = 8L
                override fun run() {
                    if (recorder !== mic) return
                    val remaining = SAMPLE_MS - (SystemClock.elapsedRealtime() - started)
                    if (remaining <= 0) { submit(mic,file); return }
                    panel.orb.level(runCatching { mic.maxAmplitude }.getOrDefault(0))
                    val seconds = (remaining + 999)/1000
                    if (seconds != last) panel.description.text = "Осталось $seconds с"
                    last = seconds
                    handler.postDelayed(this,minOf(remaining,80L))
                }
            })
        } catch (_: Exception) {
            cancel()
            result("Микрофон недоступен","Проверьте, не занят ли он другим приложением.")
        }
    }

    private fun submit(mic: MediaRecorder, file: File) {
        val ok = runCatching { mic.stop() }.isSuccess
        runCatching { mic.release() }
        recorder = null
        sample = null
        if (!ok) {
            file.delete()
            result("Не удалось записать звук","Попробуйте ещё раз.")
            return
        }
        panel.show("Ищу песню…", "Сравниваю фрагмент с музыкой в AudD.")
        panel.orb.search()
        val id = ++operation
        panel.action("Отменить") { cancel(); ready() }
        Thread {
            val answer = try { match(file,id) }
            catch (_: Exception) { "Нет ответа от AudD" to "Проверьте интернет и повторите попытку." }
            finally { file.delete() }
            runOnUiThread {
                if (id == operation && !isFinishing && !isDestroyed) result(answer.first,answer.second)
            }
        }.start()
    }

    private fun match(file: File, id: Int): Pair<String,String> {
        val token=Secrets.get(this,"audd")?:error("token")
        val c=URL("https://api.audd.io/").openConnection() as HttpsURLConnection
        val b="Island"+java.util.UUID.randomUUID()
        try {
            synchronized(this) {
                check(operation == id)
                connection = c
            }
            c.requestMethod="POST";c.connectTimeout=9000;c.readTimeout=16000;c.instanceFollowRedirects=false;c.doOutput=true
            c.setRequestProperty("Content-Type","multipart/form-data; boundary="+b)
            c.outputStream.use{
                it.write(("--$b\r\nContent-Disposition: form-data; name=\"api_token\"\r\n\r\n$token\r\n"+
                    "--$b\r\nContent-Disposition: form-data; name=\"file\"; filename=\"song.m4a\"\r\nContent-Type: audio/mp4\r\n\r\n").toByteArray())
                file.inputStream().use{stream->stream.copyTo(it)}
                it.write("\r\n--$b--\r\n".toByteArray())
            }
            val stream = if (c.responseCode in 200..299) c.inputStream else c.errorStream ?: error("HTTP")
            val r = JSONObject(stream.bufferedReader().use { it.readText() })
            if (r.optString("status") != "success")
                return "Поиск недоступен" to "Проверьте код и лимит запросов в AudD."
            val song = r.optJSONObject("result")
                ?: return "Совпадений нет" to "Попробуйте более громкий фрагмент без разговоров."
            return song.optString("title","Песня найдена") to song.optString("artist")
        } finally {
            synchronized(this) { if (connection === c) connection = null }
            c.disconnect()
        }
    }

    private fun result(title: String, description: String) {
        panel.show(title, description)
        panel.action("Слушать ещё раз", primary = true) { requestMic() }
        panel.action("Готово") { finish() }
        panel.note("Управление кодом AudD") { settings() }
    }
    private fun cancel() {
        handler.removeCallbacksAndMessages(null)
        runCatching { recorder?.release() }
        recorder = null
        sample?.delete()
        sample = null
        val pending = synchronized(this) {
            operation++
            connection.also { connection = null }
        }
        if (pending != null) Thread { runCatching { pending.disconnect() } }.start()
    }
    override fun onPause() {
        if (recorder != null) { cancel(); ready() }
        super.onPause()
    }
    override fun onDestroy() {
        cancel()
        super.onDestroy()
    }
}
