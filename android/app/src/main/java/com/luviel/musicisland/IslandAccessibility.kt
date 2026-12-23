package com.luviel.musicisland

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent

/** Для управления видимостью хватает метаданных системного окна, дерево интерфейса не запрашиваем. */
class IslandAccessibility : AccessibilityService() {
    override fun onServiceConnected() {
        IslandHost.attach(this, true)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        event ?: return
        val pkg = event.packageName?.toString() ?: return
        if (pkg == "com.miui.screenshot" || pkg == "com.android.systemui") {
            if (pkg == "com.miui.screenshot" || event.className?.contains("screenshot", true) == true ||
                event.contentDescription?.let { label -> screenshotLabels.any { label.contains(it, true) } } == true) {
                IslandHost.screenshotPreview()
            }
            return
        }
        if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) IslandHost.foreground(pkg)
    }
    private val screenshotLabels = listOf("screenshot", "снимок экрана", "скриншот", "截屏", "截图")

    override fun onInterrupt() {}

    override fun onUnbind(intent: android.content.Intent?): Boolean {
        IslandHost.detach(true)
        return super.onUnbind(intent)
    }
}
