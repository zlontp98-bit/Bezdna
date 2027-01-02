package app.bezdna;

import java.io.InputStream;

/** Версия для Google Play: файлы игры только из самого приложения, обновляет его магазин. */
class Edition {
    final MainActivity a;
    Edition(MainActivity a) { this.a = a; }

    Object bridge() { return new Bridge(a); }

    InputStream open(String path) throws Exception { return a.getAssets().open("game/" + path); }
}
