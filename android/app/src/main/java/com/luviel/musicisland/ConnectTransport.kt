package com.luviel.musicisland

import java.io.ByteArrayOutputStream
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLException

/** Android Connect has one HTTPS origin. No arbitrary URLs, redirects or custom trust managers. */
internal class ConnectTransport {
    data class Result(val status: Int = 0, val body: String = "", val failure: String = "", val unsent: Boolean = false)

    private class Call {
        val cancelled = AtomicBoolean()
        @Volatile var connection: HttpsURLConnection? = null
    }

    private val pool = Executors.newFixedThreadPool(4)
    private val active = ConcurrentHashMap<Int, Call>()
    private val publicOps = setOf("create", "join", "roomcreate", "roomjoin")
    private val operations = publicOps + setOf("roomoffer", "roomanswer", "roomsync", "roomleave", "approve", "invite", "rename", "stats", "status", "poll", "run", "reply", "state", "revoke")
    private val tokenPattern = Regex("[0-9a-f]{64}")

    fun send(id: Int, op: String, token: String, body: String, done: (Result) -> Unit) {
        if (op !in operations || id < 1 || body.length > 92160 ||
            (if (op in publicOps) token.isNotEmpty() else !tokenPattern.matches(token))) {
            done(Result(failure = "invalid"))
            return
        }
        val call = Call()
        if (active.size >= 12 || active.putIfAbsent(id, call) != null) {
            done(Result(failure = "busy"))
            return
        }
        pool.execute {
            try {
                done(if (call.cancelled.get()) Result(failure = "aborted") else request(call, op, token, body))
            } finally {
                active.remove(id, call)
            }
        }
    }

    fun cancel(id: Int) {
        val call = active[id] ?: return
        if (!call.cancelled.getAndSet(true)) {
            val connection = call.connection ?: return
            // Some Android HTTP implementations wait for I/O during disconnect.
            pool.execute { runCatching { connection.disconnect() } }
        }
    }

    fun close() {
        active.keys.forEach { cancel(it) }
        pool.shutdown()
    }

    private fun request(call: Call, op: String, token: String, body: String): Result {
        var sent = false
        try {
            val bytes = body.toByteArray(Charsets.UTF_8)
            val conn = URL("https://music.ltunblock.online/v1/$op").openConnection() as HttpsURLConnection
            call.connection = conn
            conn.apply {
                instanceFollowRedirects = false
                useCaches = false
                connectTimeout = 12000
                readTimeout = if (op == "poll" || op == "run") 25000 else 18000
                requestMethod = "POST"
                doOutput = true
                setFixedLengthStreamingMode(bytes.size)
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "Music-Island-Android")
                if (token.isNotEmpty()) setRequestProperty("Authorization", "Bearer $token")
            }
            if (call.cancelled.get()) return Result(failure = "aborted")
            conn.outputStream.use {
                if (call.cancelled.get()) return Result(failure = "aborted")
                sent = true
                it.write(bytes)
            }
            val status = conn.responseCode
            if (status !in 200..299) {
                val json = conn.contentType?.startsWith("application/json", true) == true
                conn.errorStream?.close()
                return Result(status, failure = if (json) "api" else "gateway")
            }
            val input = conn.inputStream
            val out = ByteArrayOutputStream()
            input.use {
                val buffer = ByteArray(8192)
                while (true) {
                    val n = it.read(buffer)
                    if (n < 0) break
                    if (out.size() + n > 196608) return Result(failure = "response")
                    out.write(buffer, 0, n)
                }
            }
            return Result(status, out.toString("UTF-8"))
        } catch (e: Exception) {
            val failure = when {
                call.cancelled.get() -> "aborted"
                e is UnknownHostException -> "dns"
                e is SSLException -> "tls"
                e is SocketTimeoutException -> "timeout"
                e is ConnectException -> "connect"
                else -> "network"
            }
            return Result(failure = failure, unsent = !sent)
        } finally {
            runCatching { call.connection?.disconnect() }
            call.connection = null
        }
    }
}
