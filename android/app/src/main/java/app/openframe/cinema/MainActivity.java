package app.openframe.cinema;

import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

public class MainActivity extends BridgeActivity {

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

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Bridge capBridge = getBridge();
        if (capBridge == null) return;

        WebView webView = capBridge.getWebView();
        if (webView != null) {
            WebSettings settings = webView.getSettings();
            settings.setSupportMultipleWindows(false);
            settings.setJavaScriptCanOpenWindowsAutomatically(false);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setCacheMode(WebSettings.LOAD_DEFAULT);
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
    }
}
