package app.bezdna;

import java.io.*;
import java.security.MessageDigest;
import java.util.Enumeration;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/** Сборка уже содержит все файлы игры. Обновляем только данные WebView. */
final class GameArchive {
    private static final String ROOT = "assets/game/";
    private static final long LIMIT = 128L * 1024 * 1024;
    interface Progress { void received(long bytes); }

    static void receive(InputStream in, File file, long size, String expected, Progress progress) throws Exception {
        if (size <= 0 || size > LIMIT) throw new IOException("неверный размер обновления");
        // Сверяем размер и Git blob ID с данными API репозитория.
        MessageDigest hash = MessageDigest.getInstance("SHA-1");
        hash.update(("blob " + size + "\0").getBytes("US-ASCII"));
        byte[] buf = new byte[32768];
        long received = 0, next = 0;
        try (FileOutputStream os = new FileOutputStream(file)) {
            int n;
            while ((n = in.read(buf)) != -1) {
                received += n;
                if (received > size) throw new IOException("размер обновления изменился");
                os.write(buf, 0, n);
                hash.update(buf, 0, n);
                if (received >= next) {
                    progress.received(received);
                    next = received + 128 * 1024;
                }
            }
        }
        StringBuilder actual = new StringBuilder();
        for (byte b : hash.digest()) actual.append(Integer.toHexString((b & 255) + 256).substring(1));
        if (received != size || !expected.equals(actual.toString()))
            throw new IOException("файл обновления изменился, попробуй ещё раз");
    }

    static void extract(File file, File tmp, String sha) throws Exception {
        String root = tmp.getCanonicalPath() + File.separator;
        byte[] buf = new byte[32768];
        long total = 0;
        try (ZipFile zip = new ZipFile(file)) {
            ZipEntry version = zip.getEntry(ROOT + "version.txt");
            if (version == null || version.getSize() != sha.length()) throw new IOException("нет версии игры");
            try (DataInputStream in = new DataInputStream(zip.getInputStream(version))) {
                in.readFully(buf, 0, sha.length());
                if (!sha.equals(new String(buf, 0, sha.length(), "US-ASCII")))
                    throw new IOException("сборка ещё готовится, попробуй позже");
            }
            Enumeration<? extends ZipEntry> entries = zip.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                if (entry.isDirectory() || !entry.getName().startsWith(ROOT)) continue;
                File dest = new File(tmp, entry.getName().substring(ROOT.length()));
                if (!dest.getCanonicalPath().startsWith(root)) throw new IOException("неверный путь");
                File parent = dest.getParentFile();
                if (!parent.isDirectory() && !parent.mkdirs()) throw new IOException("нет места для игры");
                try (InputStream in = zip.getInputStream(entry); FileOutputStream os = new FileOutputStream(dest)) {
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        total += n;
                        if (total > LIMIT) throw new IOException("слишком большой архив");
                        os.write(buf, 0, n);
                    }
                }
            }
        }
        for (String name : new String[] {"index.html", "src/main.js", "vendor/three.min.js"})
            if (!new File(tmp, name).isFile()) throw new IOException("архив неполный");
    }
}
