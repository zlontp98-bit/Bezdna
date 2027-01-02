package app.bezdna;

import android.app.Activity;
import android.content.SharedPreferences;
import android.webkit.JavascriptInterface;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

/**
 * Личная версия: сначала игра запускается из копии, зашитой в APK. Кнопка «Обновить» скачивает свежую
 * версию из репозитория, и дальше игра запускается уже из неё. В Google Play так нельзя (android/play).
 */
class Edition {
    static final String REPO = "zlontp98-bit/Bezdna";
    final MainActivity a;
    final File gameDir;
    volatile boolean busy;

    Edition(MainActivity a) {
        this.a = a;
        gameDir = new File(a.getFilesDir(), "game");

        File prev = new File(a.getFilesDir(), "game_previous");
        if (!gameDir.exists() && prev.exists()) prev.renameTo(gameDir);

        // после установки нового APK скачанная ранее версия может быть старее зашитой — убираем её
        SharedPreferences p = a.getPreferences(Activity.MODE_PRIVATE);
        long installed = 0;
        try { installed = a.getPackageManager().getPackageInfo(a.getPackageName(), 0).lastUpdateTime; } catch (Exception ignored) { }
        if (p.getLong("apk", 0) != installed) {
            deleteTree(gameDir);
            p.edit().putLong("apk", installed).apply();
        }
    }

    Object bridge() { return new UpdateBridge(a); }

    /** Файл игры: скачанный, а если его нет, зашитый. */
    InputStream open(String path) throws Exception {
        File f = new File(gameDir, path);
        return f.isFile() ? new FileInputStream(f) : a.getAssets().open("game/" + path);
    }

    void report(final String state, final String text) {
        a.runOnUiThread(new Runnable() {
            public void run() {
                String t = text.replace("\\", "\\\\").replace("'", "\\'");
                a.web.evaluateJavascript("window.onBezdnaUpdate&&window.onBezdnaUpdate('" + state + "','" + t + "')", null);
            }
        });
    }

    HttpURLConnection connect(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(12000);
        c.setReadTimeout(20000);
        c.setRequestProperty("User-Agent", "game-updater");
        return c;
    }

    String latestVersion() throws Exception {
        // последний коммит, который менял папку game/ (сама игра, без оболочки)
        HttpURLConnection c = connect("https://api.github.com/repos/" + REPO + "/commits?path=game&per_page=1");
        if (c.getResponseCode() != 200) throw new Exception("сервер ответил " + c.getResponseCode());
        InputStream in = c.getInputStream();
        byte[] buf = new byte[512];
        int n = 0, r;
        while (n < buf.length && (r = in.read(buf, n, buf.length - n)) > 0) n += r;
        in.close();
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"sha\"\\s*:\\s*\"([0-9a-f]{40})\"")
                .matcher(new String(buf, 0, n, "UTF-8"));
        if (!m.find()) throw new Exception("неожиданный ответ сервера");
        return m.group(1);
    }

    /** Берём готовую сборку вместо ZIP репозитория с документацией и предыдущим APK. */
    void download(String sha) throws Exception {
        HttpURLConnection metadata = connect("https://api.github.com/repos/" + REPO + "/contents/dist/bezdna.apk");
        JSONObject info;
        try (InputStream input = metadata.getInputStream();
             java.io.ByteArrayOutputStream body = new java.io.ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = input.read(buf)) != -1) body.write(buf, 0, n);
            info = new JSONObject(body.toString("UTF-8"));
        } finally { metadata.disconnect(); }
        File file = new File(a.getCacheDir(), "bezdna-update.apk");
        File tmp = new File(a.getFilesDir(), "game_new");
        File prev = new File(a.getFilesDir(), "game_previous");
        deleteTree(tmp);
        try {
            HttpURLConnection c = connect("https://raw.githubusercontent.com/" + REPO + "/HEAD/dist/bezdna.apk?v=" + sha);
            try (InputStream input = c.getInputStream()) {
                GameArchive.receive(input, file, info.getLong("size"), info.getString("sha"),
                    new GameArchive.Progress() {
                        public void received(long n) { report("downloading", "Скачиваем… " + n / 1024 + " КБ"); }
                    });
            } finally { c.disconnect(); }
            GameArchive.extract(file, tmp, sha);
            deleteTree(prev);
            if (gameDir.exists() && !gameDir.renameTo(prev)) throw new Exception("не удалось сохранить прежнюю версию");
            if (!tmp.renameTo(gameDir)) {
                if (prev.exists()) prev.renameTo(gameDir);
                throw new Exception("не удалось сохранить файлы");
            }
            deleteTree(prev);
        } finally {
            file.delete();
            deleteTree(tmp);
        }
    }

    static void deleteTree(File f) {
        if (f == null || !f.exists()) return;
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteTree(k);
        f.delete();
    }

    class UpdateBridge extends Bridge {
        UpdateBridge(MainActivity a) { super(a); }

        /** Только проверить, вышло ли обновление. */
        @JavascriptInterface
        public void check() {
            new Thread(new Runnable() {
                public void run() {
                    try {
                        String latest = latestVersion();
                        report(latest.equals(a.currentVersion()) ? "uptodate" : "available", "");
                    } catch (Exception e) {
                        report("offline", "");
                    }
                }
            }).start();
        }

        /** Проверить и, если есть новая версия, скачать её и перезапустить игру. */
        @JavascriptInterface
        public void update() {
            if (busy) return;
            busy = true;
            new Thread(new Runnable() {
                public void run() {
                    try {
                        report("checking", "Проверяем…");
                        String latest = latestVersion();
                        if (latest.equals(a.currentVersion())) {
                            report("uptodate", "У тебя последняя версия");
                        } else {
                            report("downloading", "Скачиваем…");
                            download(latest);
                            report("done", "Готово, перезапуск…");
                            a.runOnUiThread(new Runnable() {
                                public void run() { a.web.clearCache(true); a.web.loadUrl(MainActivity.START); }
                            });
                        }
                    } catch (Exception e) {
                        report("error", "Не получилось: " + (e.getMessage() == null ? "нет сети" : e.getMessage()));
                    } finally {
                        busy = false;
                    }
                }
            }).start();
        }
    }
}
