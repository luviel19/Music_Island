package com.luviel.musicisland

import android.content.Context
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Короткий журнал событий в файле приложения (filesDir/mi.log): помогает разобрать редкие сбои воспроизведения без подключения к ПК. */
object Dbg {
    private var file: File? = null
    private val fmt = SimpleDateFormat("MM-dd HH:mm:ss", Locale.US)

    fun init(ctx: Context) { if (file == null) file = File(ctx.applicationContext.filesDir, "mi.log") }

    @Synchronized fun log(msg: String) {
        val f = file ?: return
        try {
            if (f.length() > 200_000) f.writeText(f.readText().takeLast(80_000))
            f.appendText("${fmt.format(Date())} $msg\n")
        } catch (_: Exception) {}
    }
}
