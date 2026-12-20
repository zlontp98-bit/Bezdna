package app.bezdna;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * Игра вместе по Wi-Fi или точке доступа: без интернета и без сервера.
 *
 * Хозяин открывает TCP-порт {@link #PORT} и раз в секунду кричит в сеть по UDP «тут игра» —
 * так гости находят его сами. Гость подключается к хозяину по TCP. Сообщения — строки JSON,
 * по одной в строке; что в них, решает игра (game/src/net.js), здесь только доставка.
 *
 * Класс не знает про Android: его можно проверить обычной Java (см. tests/lan-net).
 */
public class LanNet {
    public static final int PORT = 47390, BEACON = 47391;
    public static final int MAX_GUESTS = 3;
    static final String MAGIC = "BEZDNA1";

    /** Что сеть сообщает игре. Вызовы приходят из фоновых потоков. */
    public interface Listener {
        /** kind: open, msg, close (хозяин: гость cid), connected, msg, disconnected (гость), found, error */
        void event(String kind, int cid, String data);
    }

    final Listener out;
    volatile boolean hosting, scanning;
    ServerSocket server;
    DatagramSocket beacon, scanSock;
    final Map<Integer, Conn> guests = new ConcurrentHashMap<>();
    int nextCid = 1;
    volatile String hostName = "";
    volatile Conn host; // мы гость: связь с хозяином

    public LanNet(Listener out) { this.out = out; }

    /** Одно соединение: читаем в своём потоке, пишем из очереди в другом (игра не ждёт сеть). */
    class Conn {
        final Socket s; final int cid;
        final LinkedBlockingQueue<String> q = new LinkedBlockingQueue<>();
        volatile boolean alive = true;
        Conn(Socket s, int cid) { this.s = s; this.cid = cid; }

        void start(final boolean asHost) {
            new Thread(new Runnable() { public void run() {
                try {
                    OutputStream o = s.getOutputStream();
                    while (alive) {
                        String m = q.poll(1, TimeUnit.SECONDS);
                        if (m == null) continue;
                        o.write((m + "\n").getBytes("UTF-8"));
                        // всё, что накопилось, — одной пачкой
                        for (String more; (more = q.poll()) != null; ) o.write((more + "\n").getBytes("UTF-8"));
                        o.flush();
                    }
                } catch (Exception e) { close(); }
            } }, "net-out").start();
            new Thread(new Runnable() { public void run() {
                try {
                    BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream(), "UTF-8"));
                    for (String line; alive && (line = in.readLine()) != null; ) {
                        if (line.isEmpty()) continue;
                        out.event("msg", asHost ? cid : 0, line);
                    }
                } catch (SocketTimeoutException e) {
                    // долго молчит: телефон уснул или ушёл из сети
                } catch (Exception ignored) { }
                close();
            } }, "net-in").start();
        }

        void send(String m) { if (alive) q.offer(m); }

        void close() {
            if (!alive) return;
            alive = false;
            try { s.close(); } catch (Exception ignored) { }
            if (guests.remove(cid) != null) out.event("close", cid, "");
            if (host == this) { host = null; out.event("disconnected", 0, ""); }
        }
    }

    // ---------- хозяин ----------

    /** Открыть игру. Возвращает адреса этого телефона в локальных сетях (через запятую). */
    public synchronized String host(String name) throws Exception {
        hostName = name == null ? "" : name.replace('\n', ' ');
        if (hosting) return addresses();
        server = new ServerSocket();
        server.setReuseAddress(true);
        server.bind(new InetSocketAddress(PORT));
        hosting = true;
        new Thread(new Runnable() { public void run() {
            while (hosting) {
                try {
                    Socket s = server.accept();
                    if (guests.size() >= MAX_GUESTS) {
                        s.getOutputStream().write("{\"t\":\"refuse\",\"why\":\"full\"}\n".getBytes("UTF-8"));
                        s.close();
                        continue;
                    }
                    setup(s);
                    Conn c;
                    synchronized (LanNet.this) { c = new Conn(s, nextCid++); }
                    guests.put(c.cid, c);
                    out.event("open", c.cid, s.getInetAddress().getHostAddress());
                    c.start(true);
                } catch (Exception e) {
                    if (hosting) out.event("error", 0, "accept: " + e.getMessage());
                }
            }
        } }, "net-accept").start();
        beacon = new DatagramSocket();
        beacon.setBroadcast(true);
        new Thread(new Runnable() { public void run() {
            while (hosting) {
                try {
                    byte[] b = (MAGIC + "|" + PORT + "|" + guests.size() + "|" + hostName).getBytes("UTF-8");
                    for (InetAddress a : broadcasts()) {
                        try { beacon.send(new DatagramPacket(b, b.length, a, BEACON)); } catch (Exception ignored) { }
                    }
                    Thread.sleep(1000);
                } catch (Exception e) { if (!hosting) break; }
            }
        } }, "net-beacon").start();
        return addresses();
    }

    public synchronized void stopHost() {
        hosting = false;
        try { if (server != null) server.close(); } catch (Exception ignored) { }
        if (beacon != null) beacon.close();
        for (Conn c : new ArrayList<>(guests.values())) c.close();
        guests.clear();
    }

    /** cid 0 — всем гостям. */
    public void sendTo(int cid, String m) {
        if (cid == 0) { for (Conn c : guests.values()) c.send(m); return; }
        Conn c = guests.get(cid);
        if (c != null) c.send(m);
    }

    public void kick(int cid) { Conn c = guests.get(cid); if (c != null) c.close(); }

    // ---------- гость ----------

    /** Слушать, кто рядом открыл игру: found → «адрес|игроков|имя». */
    public synchronized void scan(boolean on) {
        if (!on) { scanning = false; if (scanSock != null) scanSock.close(); scanSock = null; return; }
        if (scanning) return;
        try {
            scanSock = new DatagramSocket(null);
            scanSock.setReuseAddress(true);
            scanSock.setBroadcast(true);
            scanSock.bind(new InetSocketAddress(BEACON));
        } catch (Exception e) {
            out.event("error", 0, "scan: " + e.getMessage());
            return;
        }
        scanning = true;
        final DatagramSocket sock = scanSock;
        new Thread(new Runnable() { public void run() {
            byte[] buf = new byte[512];
            while (scanning) {
                try {
                    DatagramPacket p = new DatagramPacket(buf, buf.length);
                    sock.receive(p);
                    String m = new String(p.getData(), 0, p.getLength(), "UTF-8");
                    String[] f = m.split("\\|", 4);
                    if (f.length < 4 || !MAGIC.equals(f[0])) continue;
                    out.event("found", 0, p.getAddress().getHostAddress() + "|" + f[2] + "|" + f[3]);
                } catch (Exception e) { if (!scanning) break; }
            }
        } }, "net-scan").start();
    }

    /** Подключиться к хозяину (в фоне): connected или error. */
    public void join(final String address) {
        leave();
        new Thread(new Runnable() { public void run() {
            try {
                Socket s = new Socket();
                s.connect(new InetSocketAddress(address.trim(), PORT), 6000);
                setup(s);
                Conn c = new Conn(s, 0);
                host = c;
                out.event("connected", 0, address);
                c.start(false);
            } catch (Exception e) {
                out.event("error", 0, "join: " + (e.getMessage() == null ? "нет связи" : e.getMessage()));
            }
        } }, "net-join").start();
    }

    public void send(String m) { Conn c = host; if (c != null) c.send(m); }

    public void leave() { Conn c = host; host = null; if (c != null) { c.alive = false; try { c.s.close(); } catch (Exception ignored) { } } }

    public boolean connected() { return host != null; }

    // ---------- общее ----------

    static void setup(Socket s) throws Exception {
        s.setTcpNoDelay(true);
        s.setKeepAlive(true);
        // игра шлёт что-нибудь хотя бы раз в секунду; 40 с тишины — связь пропала
        s.setSoTimeout(40000);
    }

    /** Адреса этого устройства в локальных сетях (Wi-Fi, точка доступа). */
    public static String addresses() {
        List<String> r = new ArrayList<>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                    InetAddress a = ia.getAddress();
                    if (a instanceof Inet4Address && a.isSiteLocalAddress()) r.add(a.getHostAddress());
                }
            }
        } catch (Exception ignored) { }
        StringBuilder b = new StringBuilder();
        for (String s : r) { if (b.length() > 0) b.append(','); b.append(s); }
        return b.toString();
    }

    /** Куда кричать «тут игра»: широковещательный адрес каждой сети (у точки доступа он свой). */
    static List<InetAddress> broadcasts() {
        List<InetAddress> r = new ArrayList<>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                    InetAddress b = ia.getBroadcast();
                    if (b != null && ia.getAddress() instanceof Inet4Address) r.add(b);
                }
            }
            r.add(InetAddress.getByName("255.255.255.255"));
        } catch (Exception ignored) { }
        return r;
    }
}
