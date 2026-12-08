package app.openframe.cinema;

import android.annotation.SuppressLint;
import android.app.DownloadManager;
import android.content.Context;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

public class MainActivity extends BridgeActivity {

    private View customFullscreenView = null;
    private WebChromeClient.CustomViewCallback customViewCallback = null;
    private long lastRootBackPressMs = 0L;

    private static final Set<String> AD_DOMAINS = new HashSet<>(Arrays.asList(
        "doubleclick.net",
        "googlesyndication.com",
        "googleadservices.com",
        "adservice.google.com",
        "pagead2.googlesyndication.com",
        "tpc.googlesyndication.com",
        "google-analytics.com",
        "googletagmanager.com",
        "googletagservices.com",
        "adnxs.com",
        "pubmatic.com",
        "rubiconproject.com",
        "openx.net",
        "criteo.com",
        "criteo.net",
        "taboola.com",
        "outbrain.com",
        "mgid.com",
        "revcontent.com",
        "amazon-adsystem.com",
        "scorecardresearch.com",
        "quantserve.com",
        "connect.facebook.net",
        "ads-twitter.com",
        "popads.net",
        "popcash.net",
        "propellerads.com",
        "exoclick.com",
        "juicyads.com",
        "adsterra.com",
        "adhigh.net",
        "clickadu.com",
        "hilltopads.net",
        "a-ads.com",
        "trafficjunky.net",
        "applovin.com",
        "ironsrc.com",
        "unityads.unity3d.com",
        "adcolony.com",
        "chartboost.com",
        "vungle.com",
        "inmobi.com",
        "smartadserver.com",
        "bidswitch.net",
        "casalemedia.com",
        "demdex.net",
        "krxd.net",
        "moatads.com",
        "serving-sys.com",
        "ads.yahoo.com",
        "ads.dailymotion.com",
        "adserver.com",
        "adroll.com",
        "zedo.com",
        "adform.net",
        "yieldmo.com",
        "sharethrough.com",
        "33across.com",
        "triplelift.com",
        "indexww.com",
        "spotxchange.com",
        "lijit.com",
        "bidtellect.com",
        "adtechus.com",
        "advertising.com",
        "springserve.com",
        "aniview.com",
        "lkqd.net"
    ));

    private static boolean isBlockedAdUrl(Uri uri) {
        if (uri == null) return false;
        String host = uri.getHost();
        if (host == null) return false;
        String lowerHost = host.toLowerCase(Locale.ROOT);

        for (String blocked : AD_DOMAINS) {
            if (lowerHost.equals(blocked) || lowerHost.endsWith("." + blocked)) {
                return true;
            }
        }

        String lowerUrl = uri.toString().toLowerCase(Locale.ROOT);
        if (lowerHost.endsWith("youtube.com") || lowerHost.endsWith("youtube-nocookie.com")) {
            return lowerUrl.contains("/pagead/") ||
                lowerUrl.contains("/api/stats/ads") ||
                lowerUrl.contains("/ptracking") ||
                lowerUrl.contains("get_midroll_info") ||
                lowerUrl.contains("doubleclick");
        }
        return lowerUrl.contains("/ads/vast") ||
            lowerUrl.contains("/vast.xml") ||
            lowerUrl.contains("/popunder") ||
            lowerUrl.contains("ad_break");
    }

    private static WebResourceResponse emptyBlockedResponse(Uri uri) {
        String path = uri.getPath() != null ? uri.getPath().toLowerCase(Locale.ROOT) : "";
        String mime = path.endsWith(".js") ? "application/javascript" : "text/plain";
        return new WebResourceResponse(mime, "utf-8", new ByteArrayInputStream(new byte[0]));
    }

    private void applyCinemaWindowChrome(boolean immersiveLandscape) {
        Window window = getWindow();
        if (window == null) return;

        window.getDecorView().setBackgroundColor(Color.BLACK);
        window.setStatusBarColor(Color.BLACK);
        window.setNavigationBarColor(Color.BLACK);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, window.getDecorView());

        if (immersiveLandscape) {
            WindowCompat.setDecorFitsSystemWindows(window, false);
            if (controller != null) {
                controller.setSystemBarsBehavior(
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
                controller.hide(WindowInsetsCompat.Type.systemBars());
            }
            window.getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            );
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        } else {
            WindowCompat.setDecorFitsSystemWindows(window, true);
            if (controller != null) {
                controller.setAppearanceLightStatusBars(false);
                controller.setAppearanceLightNavigationBars(false);
                controller.show(WindowInsetsCompat.Type.systemBars());
            }
            window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        }
    }

    private void hideNativeCustomFullscreen() {
        if (customFullscreenView != null) {
            ViewGroup decor = (ViewGroup) getWindow().getDecorView();
            decor.removeView(customFullscreenView);
            customFullscreenView = null;
        }
        if (customViewCallback != null) {
            try {
                customViewCallback.onCustomViewHidden();
            } catch (Exception ignored) {}
            customViewCallback = null;
        }
        applyCinemaWindowChrome(false);
    }

    public class OpenFrameNativeBridge {
        @JavascriptInterface
        public void setImmersiveMode(final boolean enabled) {
            runOnUiThread(() -> applyCinemaWindowChrome(enabled));
        }

        @JavascriptInterface
        public void setDesktopMode(final boolean enabled) {
            runOnUiThread(() -> {
                Bridge bridge = getBridge();
                WebView wv = bridge != null ? bridge.getWebView() : null;
                if (wv == null) return;
                WebSettings ws = wv.getSettings();
                ws.setUseWideViewPort(true);
                ws.setLoadWithOverviewMode(enabled);
                if (enabled) {
                    wv.setInitialScale(0);
                }
            });
        }
    }

    @SuppressLint("JavascriptInterface")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyCinemaWindowChrome(false);

        Bridge capBridge = getBridge();
        if (capBridge == null) return;

        final WebView webView = capBridge.getWebView();
        if (webView != null) {
            webView.setBackgroundColor(Color.BLACK);
            WebSettings settings = webView.getSettings();
            settings.setSupportMultipleWindows(false);
            settings.setJavaScriptCanOpenWindowsAutomatically(false);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setCacheMode(WebSettings.LOAD_DEFAULT);
            settings.setUseWideViewPort(true);
            settings.setLoadWithOverviewMode(true);
            settings.setBuiltInZoomControls(true);
            settings.setDisplayZoomControls(false);

            webView.addJavascriptInterface(new OpenFrameNativeBridge(), "OpenFrameNative");

            // Preserve Capacitor WebRTC permissions while supporting true edge-to-edge native fullscreen video
            webView.setWebChromeClient(new BridgeWebChromeClient(capBridge) {
                @Override
                public void onShowCustomView(View view, CustomViewCallback callback) {
                    if (customFullscreenView != null) {
                        callback.onCustomViewHidden();
                        return;
                    }
                    customFullscreenView = view;
                    customViewCallback = callback;
                    view.setBackgroundColor(Color.BLACK);
                    FrameLayout decor = (FrameLayout) getWindow().getDecorView();
                    decor.addView(
                        view,
                        new FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                    );
                    applyCinemaWindowChrome(true);
                }

                @Override
                public void onHideCustomView() {
                    hideNativeCustomFullscreen();
                }
            });

            // Enable direct MP4/video saving to Android Phone Downloads folder
            webView.setDownloadListener(new DownloadListener() {
                @Override
                public void onDownloadStart(
                    String url,
                    String userAgent,
                    String contentDisposition,
                    String mimetype,
                    long contentLength
                ) {
                    if (url == null) return;
                    Uri parsed = Uri.parse(url);
                    String scheme = parsed.getScheme() != null ? parsed.getScheme().toLowerCase(Locale.ROOT) : "";
                    if (!"https".equals(scheme) && !"http".equals(scheme)) return;

                    try {
                        DownloadManager.Request request = new DownloadManager.Request(parsed);
                        request.setMimeType(mimetype != null && !mimetype.isEmpty() ? mimetype : "video/mp4");
                        String cookies = CookieManager.getInstance().getCookie(url);
                        if (cookies != null) request.addRequestHeader("cookie", cookies);
                        request.addRequestHeader("User-Agent", userAgent);
                        String fileName = URLUtil.guessFileName(url, contentDisposition, mimetype);
                        if (!fileName.toLowerCase(Locale.ROOT).endsWith(".mp4") &&
                            !fileName.toLowerCase(Locale.ROOT).endsWith(".webm")) {
                            fileName = fileName + ".mp4";
                        }
                        request.setTitle(fileName);
                        request.setDescription("Saving OpenFrame video to Mobile Downloads");
                        request.allowScanningByMediaScanner();
                        request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                        request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "OpenFrame/" + fileName);

                        DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                        if (dm != null) {
                            dm.enqueue(request);
                            Toast.makeText(
                                MainActivity.this,
                                "Downloading to Downloads/OpenFrame/" + fileName,
                                Toast.LENGTH_LONG
                            ).show();
                        }
                    } catch (Exception ignored) {
                        Toast.makeText(
                            MainActivity.this,
                            "Unable to start download on this device.",
                            Toast.LENGTH_SHORT
                        ).show();
                    }
                }
            });
        }

        capBridge.setWebViewClient(new BridgeWebViewClient(capBridge) {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request != null ? request.getUrl() : null;
                if (isBlockedAdUrl(url)) {
                    return emptyBlockedResponse(url);
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request != null ? request.getUrl() : null;
                if (url != null) {
                    String scheme = url.getScheme() != null ? url.getScheme().toLowerCase(Locale.ROOT) : "";
                    if ("intent".equals(scheme) || "market".equals(scheme) || isBlockedAdUrl(url)) {
                        return true;
                    }
                    String host = url.getHost() != null ? url.getHost().toLowerCase(Locale.ROOT) : "";
                    String path = url.getPath() != null ? url.getPath().toLowerCase(Locale.ROOT) : "";
                    // Prevent iframe watermark clicks from leaving OpenFrame to external channel/watch pages
                    if ((host.endsWith("youtube.com") || host.equals("youtu.be")) && !path.startsWith("/embed/")) {
                        return true;
                    }
                    if (host.endsWith("dailymotion.com") && !path.startsWith("/embed/")) {
                        return true;
                    }
                }
                return super.shouldOverrideUrlLoading(view, request);
            }
        });

        // YouTube / Netflix / Hotstar-style step-by-step Back Navigation
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (customFullscreenView != null) {
                    hideNativeCustomFullscreen();
                    return;
                }
                if (webView != null) {
                    webView.evaluateJavascript(
                        "(function(){ try { return window.__openframeHandleBack ? Boolean(window.__openframeHandleBack()) : false; } catch(e) { return false; } })()",
                        new ValueCallback<String>() {
                            @Override
                            public void onReceiveValue(String value) {
                                boolean handledInApp = "true".equalsIgnoreCase(value != null ? value.trim() : "");
                                if (handledInApp) {
                                    return;
                                }
                                long now = System.currentTimeMillis();
                                if (now - lastRootBackPressMs <= 2000L) {
                                    finish();
                                } else {
                                    lastRootBackPressMs = now;
                                    Toast.makeText(
                                        MainActivity.this,
                                        "Press back again to exit OpenFrame",
                                        Toast.LENGTH_SHORT
                                    ).show();
                                }
                            }
                        }
                    );
                } else {
                    finish();
                }
            }
        });
    }
}
