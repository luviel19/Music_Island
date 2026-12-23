package com.luviel.musicisland

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent

/**
 * Служба специальных возможностей нужна только для одного: окно типа ACCESSIBILITY_OVERLAY рисуется поверх строки
 * состояния и принимает касания, обычное окно «поверх приложений» этого не умеет. События экрана и содержимое
 * окон приложение не читает (в настройках службы это запрещено).
 */
class IslandAccessibility : AccessibilityService() {
    override fun onServiceConnected() {
        IslandHost.attach(this, true)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if(event?.eventType!=AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED)return
        val pkg=event.packageName?.toString()?:return
        if(pkg!="com.android.systemui") IslandHost.foreground(pkg)
    }
    override fun onInterrupt() {}

    override fun onUnbind(intent: android.content.Intent?): Boolean {
        IslandHost.detach(true)
        return super.onUnbind(intent)
    }
}
