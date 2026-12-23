package com.luviel.musicisland

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.media.MediaRecorder
import android.content.pm.PackageManager
import android.content.Intent
import android.widget.EditText
import android.widget.Toast
import java.net.URL
import java.io.File
import org.json.JSONObject

class SongActivity:Activity(){
    private var recorder:MediaRecorder?=null
    private var sample:File?=null
    private val handler=Handler(Looper.getMainLooper())
    private var dialog:AlertDialog?=null
    override fun onCreate(savedInstanceState:Bundle?){
        super.onCreate(savedInstanceState)
        val field=EditText(this).apply{
            setSingleLine()
            hint="API-токен AudD"
            inputType=android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
            setText(Secrets.get(this@SongActivity,"audd").orEmpty())
        }
        dialog=AlertDialog.Builder(this).setTitle("Что за песня?")
            .setMessage("По кнопке «Слушать» Music Island запишет 8 секунд с микрофона и отправит фрагмент на api.audd.io для поиска. Локальная запись будет удалена. Введите свой токен AudD или откройте поиск Google.")
            .setView(field).setPositiveButton("Слушать",null)
            .setNeutralButton("Google",null)
            .setNegativeButton("Закрыть"){_,_->finish()}.setOnCancelListener{finish()}.show()
        dialog?.getButton(-3)?.setOnClickListener {
            try{
                startActivity(Intent("com.google.android.googlequicksearchbox.MUSIC_SEARCH").setPackage("com.google.android.googlequicksearchbox"))
                finish()
            }catch(e:Exception){Toast.makeText(this,"Поиск песен Google на устройстве недоступен",Toast.LENGTH_LONG).show()}
        }
        dialog?.getButton(-1)?.setOnClickListener{
            val token=field.text.toString().trim()
            if(!Regex("[a-zA-Z0-9._-]{4,200}").matches(token)){field.error="Введите токен AudD";return@setOnClickListener}
            Secrets.put(this,"audd",token);dialog?.dismiss()
            val perm=android.Manifest.permission.RECORD_AUDIO
            if(checkSelfPermission(perm)==PackageManager.PERMISSION_GRANTED)listen()
            else requestPermissions(arrayOf(perm),18)
        }
    }
    override fun onRequestPermissionsResult(code:Int,permissions:Array<out String>,results:IntArray){
        super.onRequestPermissionsResult(code,permissions,results)
        if(code==18&&results.firstOrNull()==PackageManager.PERMISSION_GRANTED)listen()else finish()
    }
    private fun listen(){
        try{
            val file=File.createTempFile("mic-",".m4a",cacheDir);sample=file
            val mic=if(android.os.Build.VERSION.SDK_INT>=31)MediaRecorder(this)else MediaRecorder()
            recorder=mic
            mic.setAudioSource(MediaRecorder.AudioSource.MIC)
            mic.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            mic.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            mic.setAudioSamplingRate(44100);mic.setAudioEncodingBitRate(96000)
            mic.setOutputFile(file.absolutePath);mic.prepare();mic.start()
            dialog=AlertDialog.Builder(this).setTitle("Слушаю…").setMessage("8 секунд")
                .setNegativeButton("Отменить"){_,_->cancel();finish()}.setOnCancelListener{cancel();finish()}.show()
            for(i in 1..7)handler.postDelayed({dialog?.setMessage("Осталось "+(8-i)+" с")},i*1000L)
            handler.postDelayed({
                val ok=runCatching{mic.stop()}.isSuccess
                mic.release();recorder=null;sample=null
                if(!ok){file.delete();result("Не удалось записать фрагмент");return@postDelayed}
                dialog?.dismiss();dialog=AlertDialog.Builder(this).setMessage("Ищу песню…").setOnCancelListener{finish()}.show()
                Thread{
                    val text=try{match(file)}catch(e:Exception){"Не удалось получить ответ AudD. Проверьте сеть и токен."}finally{file.delete()}
                    runOnUiThread{if(!isFinishing&&!isDestroyed)result(text)}
                }.start()
            },8000)
        }catch(e:Exception){cancel();result("Микрофон недоступен")}
    }
    private fun match(file:File):String{
        val token=Secrets.get(this,"audd")?:error("token")
        val c=URL("https://api.audd.io/").openConnection() as javax.net.ssl.HttpsURLConnection
        val b="Island"+java.util.UUID.randomUUID()
        try{
            c.requestMethod="POST";c.connectTimeout=9000;c.readTimeout=16000;c.instanceFollowRedirects=false;c.doOutput=true
            c.setRequestProperty("Content-Type","multipart/form-data; boundary="+b)
            c.outputStream.use{
                it.write(("--$b\r\nContent-Disposition: form-data; name=\"api_token\"\r\n\r\n$token\r\n"+
                    "--$b\r\nContent-Disposition: form-data; name=\"file\"; filename=\"song.m4a\"\r\nContent-Type: audio/mp4\r\n\r\n").toByteArray())
                file.inputStream().use{stream->stream.copyTo(it)}
                it.write("\r\n--$b--\r\n".toByteArray())
            }
            val r=JSONObject(c.inputStream.bufferedReader().use{it.readText()})
            if(r.optString("status")!="success")return "Проверьте токен и лимит запросов AudD"
            val song=r.optJSONObject("result")?:return "Совпадений нет"
            return song.optString("artist")+" — "+song.optString("title")
        }finally{c.disconnect()}
    }
    private fun result(text:String){
        dialog?.dismiss()
        dialog=AlertDialog.Builder(this).setTitle("Поиск музыки").setMessage(text)
            .setPositiveButton("Готово"){_,_->finish()}.setOnCancelListener{finish()}.show()
    }
    private fun cancel(){
        handler.removeCallbacksAndMessages(null)
        runCatching{recorder?.release()};recorder=null
        sample?.delete();sample=null
    }
    override fun onPause(){super.onPause();if(recorder!=null){cancel();finish()}}
    override fun onDestroy(){cancel();dialog?.dismiss();super.onDestroy()}
}
