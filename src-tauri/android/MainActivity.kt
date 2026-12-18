package com.cubolateral.kournal

import android.app.UiModeManager
import android.os.Build
import android.os.Bundle
import android.os.Looper
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.annotation.Keep
import androidx.annotation.RequiresApi

class MainActivity : TauriActivity() {
    private var dismissSplash: (() -> Unit)? = null
    private var contentReady = false
    private var animateSplash = true

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            keepSplashAboveContent()
            Looper.myQueue().addIdleHandler {
                clearLegacyNightMode()
                false
            }
        }
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private fun keepSplashAboveContent() {
        splashScreen.setOnExitAnimationListener { overlay ->
            dismissSplash = {
                if (animateSplash) {
                    overlay.animate().alpha(0f).setDuration(200L)
                        .withEndAction { overlay.remove() }.start()
                } else {
                    overlay.remove()
                }
            }

            // If JavaScript never signals readiness, the overlay still clears.
            overlay.postDelayed({ revealContent() }, 4_000L)
            if (contentReady) revealContent()
        }
    }

    @Keep
    fun startupContentReady(webView: WebView, animate: Boolean) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return

        animateSplash = animate
        webView.postVisualStateCallback(0L, object : WebView.VisualStateCallback() {
            override fun onComplete(requestId: Long) {
                revealContent()
            }
        })

        webView.postDelayed({ revealContent() }, 250L)
    }

    private fun revealContent() {
        contentReady = true
        val dismiss = dismissSplash
        dismissSplash = null
        dismiss?.invoke()
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private fun clearLegacyNightMode() {
        val migrations = getSharedPreferences("migrations", MODE_PRIVATE)
        val cleared = "cleared_splash_night_override"
        if (migrations.getBoolean(cleared, false)) return

        // Restore system theme detection for installs that registered a splash theme.
        getSystemService(UiModeManager::class.java).setApplicationNightMode(UiModeManager.MODE_NIGHT_AUTO)
        migrations.edit().putBoolean(cleared, true).apply()
    }
}
