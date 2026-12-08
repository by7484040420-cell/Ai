package app.openframe.cinema;

import android.app.DownloadManager;
import android.content.Context;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.URLUtil;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;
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
    }
}
