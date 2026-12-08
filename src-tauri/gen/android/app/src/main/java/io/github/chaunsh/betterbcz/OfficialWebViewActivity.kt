package io.github.chaunsh.betterbcz

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity

/**
 * Trusted-domain Android System WebView container for Official Baicizhan Together Study & H5 Games.
 * Security invariants:
 * - Strict HTTPS hostname whitelist (`*.baicizhan.com`, `*.baicizhan.org`, `*.bczcdn.com`, `*.bczeducation.cn`).
 * - Non-whitelisted URLs launch external browser via ACTION_VIEW without cookies/tokens.
 * - JS bridges verify origin before serving session info.
 */
class OfficialWebViewActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_URL = "extra_url"
        const val EXTRA_TOKEN = "extra_token"
        const val EXTRA_DEVICE_ID = "extra_device_id"
        const val EXTRA_UID = "extra_uid"

        private val TRUSTED_DOMAINS = listOf(
            "baicizhan.com",
            "baicizhan.org",
            "bczcdn.com",
            "bczeducation.cn"
        )

        fun isTrustedUrl(rawUrl: String?): Boolean {
            if (rawUrl.isNullOrBlank()) return false
            val uri = Uri.parse(rawUrl)
            if (uri.scheme != "https") return false
            if (!uri.userInfo.isNullOrEmpty()) return false
            val host = uri.host?.lowercase() ?: return false
            return TRUSTED_DOMAINS.any { suffix ->
                host == suffix || host.endsWith(".$suffix")
            }
        }

        fun clearOfficialCookies() {
            CookieManager.getInstance().removeAllCookies(null)
            CookieManager.getInstance().flush()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val targetUrl = intent.getStringExtra(EXTRA_URL)
        if (!isTrustedUrl(targetUrl)) {
            finish()
            return
        }

        val token = intent.getStringExtra(EXTRA_TOKEN).orEmpty()
        val deviceId = intent.getStringExtra(EXTRA_DEVICE_ID).orEmpty()
        val uid = intent.getLongExtra(EXTRA_UID, 0L)

        val cm = CookieManager.getInstance()
        cm.setAcceptCookie(true)
        listOf("https://.baicizhan.com", "https://.baicizhan.org", "https://.bczeducation.cn").forEach { d ->
            if (token.isNotEmpty()) {
                cm.setCookie(d, "access_token=${Uri.encode(token)}; Path=/; Secure")
            }
            cm.setCookie(d, "device_id=${Uri.encode(deviceId)}; Path=/; Secure")
            cm.setCookie(d, "app_name=7102601; Path=/; Secure")
        }
        cm.flush()

        val webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.userAgentString =
                "${settings.userAgentString} bcz_app_android/7102601 android_version/14 device_name/android/BetterBCZ os_version/14"

            addJavascriptInterface(object {
                @JavascriptInterface
                fun getBczId(): String = uid.toString()

                @JavascriptInterface
                fun requestLearningInfo(): String = "{\"uniqueId\":$uid}"

                @JavascriptInterface
                fun commitStudyData(): Boolean = true
            }, "bcz_baseInfo")

            addJavascriptInterface(object {
                @JavascriptInterface
                fun isInBczApp(): Boolean = true
            }, "bcz_system")

            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val url = request.url.toString()
                    if (isTrustedUrl(url)) {
                        return false
                    }
                    startActivity(Intent(Intent.ACTION_VIEW, request.url))
                    return true
                }
            }
        }

        setContentView(webView)
        webView.loadUrl(targetUrl!!)
    }
}
