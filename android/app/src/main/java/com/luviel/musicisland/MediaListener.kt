package com.luviel.musicisland

import android.content.ComponentName
import android.content.Context
import android.service.notification.NotificationListenerService

/**
 * Сервис с доступом к уведомлениям: без него система не отдаёт список медиасессий.
 * Уведомления приложение не читает. Если служба специальных возможностей не включена, остров рисуется отсюда.
 */
class MediaListener : NotificationListenerService() {
    override fun onCreate() {
        super.onCreate()
        app = applicationContext
    }

    override fun onListenerConnected() {
        app = applicationContext
        instance = this
        MediaWatcher.start(this)
        IslandHost.attach(this, false)
    }

    override fun onListenerDisconnected() {
        instance = null
        IslandHost.detach(false)
        MediaWatcher.stop()
        try { requestRebind(ComponentName(this, MediaListener::class.java)) } catch (_: Exception) {}
    }

    override fun onDestroy() {
        instance = null
        IslandHost.detach(false)
        MediaWatcher.stop()
        super.onDestroy()
    }

    companion object {
        @Volatile var app: Context? = null
        @Volatile var instance: MediaListener? = null
    }
}
