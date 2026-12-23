package pl.dorosz.pianotrainer;

import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Połączenie telefonów w tej samej sieci („Wspólne granie”): goście łączą się z tym, kto zaprasza.
 * Każde połączenie ma numer `peer`. Te same metody i zdarzenia co PeerPlugin w AppDelegate.swift.
 */
@CapacitorPlugin(name = "Peer")
public class PeerPlugin extends Plugin {

    private static final String SERVICE = "_doroszmelodie._tcp";
    private static final int PORT = 47474;
    /** Zapas ponad liczbę osób: nadmiarowym telefonom aplikacja odpowiada, że nie ma miejsca. */
    private static final int MAX_PEERS = 8;

    private static final class Peer {
        final int id;
        final Socket socket;
        final ExecutorService writer = Executors.newSingleThreadExecutor();

        Peer(int id, Socket socket) {
            this.id = id;
            this.socket = socket;
        }
    }

    // Cały stan poniżej jest używany tylko na głównym wątku.
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Set<String> found = new TreeSet<>();
    private NsdManager.RegistrationListener registration;
    private NsdManager.DiscoveryListener discovery;
    private ServerSocket server;
    private Socket connecting;
    private final Map<Integer, Peer> peers = new TreeMap<>();
    private int nextId = 1;

    @PluginMethod
    public void host(PluginCall call) {
        String name = call.getString("name", "Telefon");
        main.post(() -> {
            stopAll();
            String address = address();
            ServerSocket opened;
            try {
                opened = new ServerSocket();
                opened.setReuseAddress(true);
                opened.bind(new InetSocketAddress(PORT));
            } catch (IOException e) {
                call.reject("Nie udało się zaprosić. Zamknij aplikację i spróbuj ponownie.");
                return;
            }
            server = opened;
            new Thread(() -> accept(opened)).start();
            NsdServiceInfo info = new NsdServiceInfo();
            info.setServiceName(name + "|" + (address == null ? "" : address));
            info.setServiceType(SERVICE);
            info.setPort(PORT);
            registration = new NsdManager.RegistrationListener() {
                // Bez ogłoszenia nadal można wpisać adres ręcznie, więc to nie jest błąd.
                @Override public void onRegistrationFailed(NsdServiceInfo i, int error) { main.post(() -> { if (registration == this) registration = null; }); }
                @Override public void onUnregistrationFailed(NsdServiceInfo i, int error) {}
                @Override public void onServiceRegistered(NsdServiceInfo i) {}
                @Override public void onServiceUnregistered(NsdServiceInfo i) {}
            };
            nsd().registerService(info, NsdManager.PROTOCOL_DNS_SD, registration);
            JSObject result = new JSObject();
            if (address != null) result.put("address", address);
            call.resolve(result);
        });
    }

    /** `keep`: telefon dalej jest widoczny dla innych (synchronizacja utworów). */
    @PluginMethod
    public void browse(PluginCall call) {
        boolean keep = Boolean.TRUE.equals(call.getBoolean("keep", false));
        main.post(() -> {
            if (!keep) stopAll();
            found.clear();
            discovery = new NsdManager.DiscoveryListener() {
                @Override public void onServiceFound(NsdServiceInfo i) { update(this, i.getServiceName(), true); }
                @Override public void onServiceLost(NsdServiceInfo i) { update(this, i.getServiceName(), false); }
                // Adres można wpisać ręcznie.
                @Override public void onStartDiscoveryFailed(String type, int error) { main.post(() -> { if (discovery == this) discovery = null; }); }
                @Override public void onStopDiscoveryFailed(String type, int error) {}
                @Override public void onDiscoveryStarted(String type) {}
                @Override public void onDiscoveryStopped(String type) {}
            };
            nsd().discoverServices(SERVICE, NsdManager.PROTOCOL_DNS_SD, discovery);
            JSObject result = new JSObject();
            String address = address();
            if (address != null) result.put("address", address);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void connect(PluginCall call) {
        String address = call.getString("address", "");
        if (!address.matches("\\d{1,3}(\\.\\d{1,3}){3}")) {
            call.reject("Nieprawidłowy adres.");
            return;
        }
        main.post(() -> {
            dropConnections();
            Socket opened = new Socket();
            connecting = opened;
            new Thread(() -> {
                try {
                    opened.connect(new InetSocketAddress(InetAddress.getByName(address), PORT), 6000);
                    main.post(() -> {
                        if (connecting != opened) return;
                        connecting = null;
                        begin(opened);
                    });
                } catch (IOException e) {
                    main.post(() -> {
                        if (connecting != opened) return;
                        connecting = null;
                        quietly(opened);
                        notifyListeners("closed", new JSObject());
                    });
                }
            }).start();
            call.resolve();
        });
    }

    /** Do jednego telefonu (`peer`) albo do wszystkich. */
    @PluginMethod
    public void send(PluginCall call) {
        byte[] data = (call.getString("text", "") + "\n").getBytes(StandardCharsets.UTF_8);
        Integer only = call.getInt("peer");
        main.post(() -> {
            for (Peer to : peers.values()) {
                if (only != null && only != to.id) continue;
                to.writer.execute(() -> {
                    try {
                        OutputStream out = to.socket.getOutputStream();
                        out.write(data);
                        out.flush();
                    } catch (IOException e) {
                        main.post(() -> lost(to));
                    }
                });
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void close(PluginCall call) {
        main.post(() -> {
            stopAll();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        main.post(this::stopAll);
    }

    private NsdManager nsd() {
        return (NsdManager) getContext().getSystemService(Context.NSD_SERVICE);
    }

    private void update(NsdManager.DiscoveryListener from, String name, boolean here) {
        main.post(() -> {
            if (discovery != from) return;
            if (here) found.add(name);
            else found.remove(name);
            JSArray names = new JSArray();
            for (String n : found) names.put(n);
            JSObject event = new JSObject();
            event.put("names", names);
            notifyListeners("found", event);
        });
    }

    /** Osobny wątek: czeka na kolejne telefony. */
    private void accept(ServerSocket from) {
        while (!from.isClosed()) {
            try {
                Socket incoming = from.accept();
                main.post(() -> {
                    if (server != from || peers.size() >= MAX_PEERS) quietly(incoming);
                    else begin(incoming);
                });
            } catch (IOException e) {
                return;
            }
        }
    }

    private void begin(Socket socket) {
        Peer with = new Peer(nextId++, socket);
        peers.put(with.id, with);
        notifyListeners("open", event(with));
        new Thread(() -> {
            try {
                // Bez łączenia małych paczek: liczy się czas, a nie ilość danych.
                socket.setTcpNoDelay(true);
                BufferedReader in = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                String line;
                while ((line = in.readLine()) != null) {
                    JSObject event = event(with);
                    event.put("text", line);
                    main.post(() -> { if (peers.get(with.id) == with) notifyListeners("text", event); });
                }
            } catch (IOException e) {
                // Zerwane połączenie zgłaszamy niżej.
            }
            main.post(() -> lost(with));
        }).start();
    }

    private static JSObject event(Peer from) {
        JSObject event = new JSObject();
        event.put("peer", from.id);
        return event;
    }

    private void lost(Peer which) {
        if (!peers.remove(which.id, which)) return;
        drop(which);
        notifyListeners("closed", event(which));
    }

    private void drop(Peer which) {
        which.writer.shutdown();
        quietly(which.socket);
    }

    private void dropConnections() {
        if (connecting != null) quietly(connecting);
        connecting = null;
        for (Peer p : peers.values()) drop(p);
        peers.clear();
    }

    private void stopAll() {
        dropConnections();
        if (server != null) {
            try { server.close(); } catch (IOException e) { /* już zamknięte */ }
            server = null;
        }
        if (registration != null) {
            try { nsd().unregisterService(registration); } catch (IllegalArgumentException e) { /* nie zdążyło się ogłosić */ }
            registration = null;
        }
        if (discovery != null) {
            try { nsd().stopServiceDiscovery(discovery); } catch (IllegalArgumentException e) { /* nie zdążyło ruszyć */ }
            discovery = null;
        }
    }

    private static void quietly(Socket s) {
        try { s.close(); } catch (IOException e) { /* już zamknięte */ }
    }

    /** Adres w Wi‑Fi, we własnym hotspocie albo przy udostępnianiu przez USB i Bluetooth. Sieć komórkowa (rmnet, ccmni…) i VPN się nie liczą: inne telefony ich nie widzą. */
    private static String address() {
        String other = null;
        try {
            for (NetworkInterface card : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!card.isUp() || card.isLoopback()) continue;
                for (InetAddress a : Collections.list(card.getInetAddresses())) {
                    if (!(a instanceof Inet4Address) || !a.isSiteLocalAddress()) continue;
                    String name = card.getName();
                    if (name.matches("(wlan|swlan|ap|softap).*")) return a.getHostAddress();
                    if (name.matches("(rndis|usb|bt-pan).*")) other = a.getHostAddress();
                }
            }
        } catch (IOException e) {
            return null;
        }
        return other;
    }
}
