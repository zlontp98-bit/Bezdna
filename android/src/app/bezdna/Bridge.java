package app.bezdna;

import android.webkit.JavascriptInterface;

/** То, что игра может попросить у приложения (window.BezdnaApp). Обновление добавляет Edition личной версии. */
class Bridge {
    final MainActivity a;
    Bridge(MainActivity a) { this.a = a; }

    @JavascriptInterface
    public String version() { return a.currentVersion(); }

    // ---- игра вместе (LanNet) ----
    @JavascriptInterface
    public String netHost(String name) {
        try { a.wifiLock(true); return a.net.host(name); } catch (Exception e) { return "error:" + e.getMessage(); }
    }
    @JavascriptInterface
    public void netStopHost() { a.net.stopHost(); }
    @JavascriptInterface
    public void netSendTo(int cid, String m) { a.net.sendTo(cid, m); }
    @JavascriptInterface
    public void netKick(int cid) { a.net.kick(cid); }
    @JavascriptInterface
    public void netScan(boolean on) { if (on) a.wifiLock(true); a.net.scan(on); }
    @JavascriptInterface
    public void netJoin(String address) { a.net.join(address); }
    @JavascriptInterface
    public void netSend(String m) { a.net.send(m); }
    @JavascriptInterface
    public void netLeave() { a.net.leave(); }
    @JavascriptInterface
    public boolean netConnected() { return a.net.connected(); }
    @JavascriptInterface
    public String netAddresses() { return LanNet.addresses(); }
}
