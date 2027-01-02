package app.bezdna;

import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import org.json.JSONObject;

/**
 * Оболочка игры: WebView показывает игру из памяти телефона.
 * Откуда берутся файлы игры и как она обновляется, решает Edition. Их две:
 * android/github — личная версия с кнопкой «Обновить», android/play — версия для Google Play.
 */
public class MainActivity extends Activity {
    static final String HOST = "bezdna.game";
    static final String START = "https://" + HOST + "/index.html";

    WebView web;
    Edition edition;
    LanNet net;
    android.net.wifi.WifiManager.MulticastLock wifiLock;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        edition = new Edition(this);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setBackgroundColor(0xFFCFE2EE);
        web.addJavascriptInterface(edition.bridge(), "BezdnaApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                if (!HOST.equals(r.getUrl().getHost())) return null;
                String path = r.getUrl().getPath();
                if (path == null || path.equals("/")) path = "/index.html";
                path = path.substring(1);
                try {
                    if (path.contains("..")) throw new Exception("bad path");
                    InputStream in = edition.open(path);
                    WebResourceResponse res = new WebResourceResponse(mime(path), "utf-8", in);
                    res.setResponseHeaders(java.util.Collections.singletonMap("Cache-Control", "no-store"));
                    return res;
                } catch (Exception e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                            new java.util.HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
                }
            }
        });
        setContentView(web);
        web.loadUrl(START);

        // игра вместе по Wi-Fi: сеть сообщает игре о событиях через window.onBezdnaNet
        net = new LanNet(new LanNet.Listener() {
            public void event(final String kind, final int cid, final String data) {
                final String js = "window.onBezdnaNet&&window.onBezdnaNet('" + kind + "'," + cid + "," + JSONObject.quote(data) + ")";
                runOnUiThread(new Runnable() { public void run() { web.evaluateJavascript(js, null); } });
            }
        });
    }

    @Override
    protected void onDestroy() {
        if (net != null) { net.stopHost(); net.leave(); net.scan(false); }
        if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
        super.onDestroy();
    }

    /** Без этого многие телефоны не принимают широковещательные пакеты по Wi-Fi (поиск игры). */
    void wifiLock(boolean on) {
        try {
            if (wifiLock == null) {
                android.net.wifi.WifiManager w = (android.net.wifi.WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
                wifiLock = w.createMulticastLock("bezdna");
                wifiLock.setReferenceCounted(false);
            }
            if (on) wifiLock.acquire(); else if (wifiLock.isHeld()) wifiLock.release();
        } catch (Exception ignored) { }
    }

    static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg")) return "image/jpeg";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".ogg")) return "audio/ogg";
        return "application/octet-stream";
    }

    @Override
    public void onWindowFocusChanged(boolean has) {
        super.onWindowFocusChanged(has);
        if (has) getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }

    /** Версия игры, которая сейчас запущена (короткий номер коммита). */
    String currentVersion() {
        try {
            InputStream in = edition.open("version.txt");
            byte[] buf = new byte[64];
            int n = in.read(buf);
            in.close();
            return new String(buf, 0, Math.max(n, 0), "UTF-8").trim();
        } catch (Exception e) {
            return "";
        }
    }
}
