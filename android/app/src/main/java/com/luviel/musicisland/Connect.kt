package com.luviel.musicisland

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.EditText
import android.widget.Toast
import android.util.Base64
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.net.URL
import java.io.File
import javax.net.ssl.*
import java.security.cert.X509Certificate
import java.security.cert.CertificateException
import java.security.MessageDigest

object Connect {
    private const val KEY = "desktopSession"
    private val invitation = Regex("musicisland://pair[?]cloud=([0-9]{8})")
    fun cloudCode(raw: String) = invitation.matchEntire(raw)?.groupValues?.get(1)
    fun invite(ctx: Context, code: String) {
        Prefs.of(ctx).edit().putString("invite", code)
            .putLong("inviteUntil", System.currentTimeMillis() + 180000L).apply()
        IslandHost.command("join")
    }
    private fun validate(s: JSONObject) {
        val ip=s.getString("ip")
        require(ip.matches(Regex("""(?:10|192\.168|172\.(?:1[6-9]|2[0-9]|3[01]))(?:\.[0-9]{1,3}){2,3}""")))
        require(ip.split('.').let { it.size==4 && it.all { x -> x.toInt() in 0..255 && x.toInt().toString()==x } })
        require(s.getInt("port") in 1024..65535 && Regex("[a-f0-9]{64}").matches(s.getString("pin")))
    }
    fun parse(raw:String):JSONObject {
        val url=Uri.parse(raw.trim())
        require(url.scheme=="musicisland" && url.host=="pair")
        val data=JSONObject()
        for (k in listOf("ip","port","pin","code"))data.put(k,url.getQueryParameter(k))
        validate(data)
        require(Regex("[a-f0-9]{48}").matches(data.getString("code")))
        return data
    }
    private fun request(s:JSONObject,path:String,body:JSONObject):JSONObject {
        validate(s)
        val pin=s.getString("pin")
        val trust=object:X509TrustManager{
            override fun getAcceptedIssuers()=emptyArray<X509Certificate>()
            override fun checkClientTrusted(chain:Array<X509Certificate>,authType:String){throw CertificateException()}
            override fun checkServerTrusted(chain:Array<X509Certificate>,authType:String){
                val leaf=chain.firstOrNull()?:throw CertificateException()
                leaf.checkValidity()
                val hash=MessageDigest.getInstance("SHA-256").digest(leaf.encoded).joinToString(""){ "%02x".format(it) }
                if(hash!=pin)throw CertificateException()
            }
        }
        val ssl=SSLContext.getInstance("TLS")
        ssl.init(null,arrayOf<TrustManager>(trust),null)
        val url=URL("https",s.getString("ip"),s.getInt("port"),"/"+path)
        val c=url.openConnection(java.net.Proxy.NO_PROXY) as HttpsURLConnection
        try{
            c.sslSocketFactory=ssl.socketFactory
            c.connectTimeout=4300;c.readTimeout=18500;c.instanceFollowRedirects=false
            c.requestMethod="POST";c.doOutput=true
            c.setRequestProperty("Content-Type","application/json")
            if(path!="pair")c.setRequestProperty("Authorization","Bearer "+s.getString("token"))
            c.outputStream.use{it.write(body.toString().toByteArray())}
            require(c.responseCode==200)
            return JSONObject(c.inputStream.bufferedReader().use{it.readText()})
        }finally{c.disconnect()}
    }
    fun pair(ctx:Context,s:JSONObject){
        require(Secrets.get(ctx,"cloudConnect")==null)
        val reply=request(s,"pair",JSONObject().put("code",s.getString("code")))
        val token=reply.getString("token")
        s.put("duplex",reply.optBoolean("duplex"))
        require(Regex("[a-f0-9]{48}").matches(token))
        s.remove("code");s.put("token",token)
        Secrets.put(ctx,KEY,s.toString())
    }
    fun send(ctx:Context,msg:JSONObject):JSONObject {
        val action=msg.getString("action")
        if(action=="forget"){Secrets.put(ctx,KEY,null);return JSONObject()}
        val s=Secrets.get(ctx,KEY)?:return JSONObject()
        val session=JSONObject(s)
        if(action=="info")return JSONObject().put("saved",true).put("duplex",session.optBoolean("duplex"))
        val route=when(action){"state","publish","pulse","answer","observe"->action;else->"action"}
        return request(session,route,msg)
    }
    fun share(ctx:Context,png:String) {
        require(png.startsWith("data:image/png;base64,")&&png.length<6000000)
        val dir=File(ctx.cacheDir,"cards").apply{mkdirs()}
        val file=File(dir,"Music-Island.png")
        file.writeBytes(Base64.decode(png.substringAfter(','),Base64.DEFAULT))
        val uri=FileProvider.getUriForFile(ctx,ctx.packageName+".cards",file)
        val send=Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM,uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        ctx.startActivity(Intent.createChooser(send,"Поделиться итогами").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
class PairActivity:Activity() {
    override fun onCreate(savedInstanceState:Bundle?){
        super.onCreate(savedInstanceState)
        val link=EditText(this).apply{hint="musicisland://pair…";setSingleLine()}
        val dialog=AlertDialog.Builder(this).setTitle("Music Island Connect")
            .setNegativeButton("Отмена"){_,_->finish()}.setOnCancelListener{finish()}
        val data=intent.dataString
        val cloud=Connect.cloudCode(data.orEmpty())
        if(cloud!=null)dialog.setMessage("Связать телефон с ПК через music.ltunblock.online? Код "+cloud.chunked(4).joinToString(" "))
        else if(data==null)dialog.setView(link).setMessage("Вставьте ссылку с доверенного компьютера.")
        else dialog.setMessage("Подключить пульт к ПК "+runCatching{Connect.parse(data).getString("ip")}.getOrDefault("—")+"? Используйте только QR-код со своего компьютера.")
        dialog.setPositiveButton("Подключить"){_,_->
            if(cloud!=null){
                Connect.invite(this,cloud)
                Toast.makeText(this,"Сверьте цифры в разделе «Устройства» на ПК и телефоне",Toast.LENGTH_LONG).show()
                finish()
                return@setPositiveButton
            }
            val address=data?:link.text.toString()
            Thread{
                val ok=runCatching{Connect.pair(this,Connect.parse(address))}.isSuccess
                runOnUiThread{
                    Toast.makeText(this,if(ok)"Пульт подключён" else "Проверьте код, локальную сеть и доступ через брандмауэр ПК",Toast.LENGTH_LONG).show()
                    if(ok)IslandHost.command("lan")
                    finish()
                }
            }.start()
        }.show()
    }
}
