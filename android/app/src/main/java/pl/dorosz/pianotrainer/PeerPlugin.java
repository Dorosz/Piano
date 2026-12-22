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
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Połączenie dwóch telefonów w tej samej sieci („Wspólne granie”). Te same metody i zdarzenia co PeerPlugin w AppDelegate.swift. */
@CapacitorPlugin(name = "Peer")
public class PeerPlugin extends Plugin {

    private static final String SERVICE = "_doroszmelodie._tcp";
    private static final int PORT = 47474;

    // Cały stan poniżej jest używany tylko na głównym wątku.
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Set<String> found = new TreeSet<>();
    private NsdManager.RegistrationListener registration;
    private NsdManager.DiscoveryListener discovery;
    private ServerSocket server;
    private Socket socket;
    private ExecutorService writer;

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

    @PluginMethod
    public void browse(PluginCall call) {
        main.post(() -> {
            stopAll();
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
            call.resolve();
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
            dropConnection();
            Socket opened = new Socket();
            socket = opened;
            new Thread(() -> {
                try {
                    opened.connect(new InetSocketAddress(InetAddress.getByName(address), PORT), 6000);
                    main.post(() -> { if (socket == opened) begin(opened); });
                } catch (IOException e) {
                    main.post(() -> lost(opened));
                }
            }).start();
            call.resolve();
        });
    }

    @PluginMethod
    public void send(PluginCall call) {
        String text = call.getString("text", "");
        main.post(() -> {
            Socket to = socket;
            if (to == null || writer == null) {
                call.reject("Brak połączenia.");
                return;
            }
            writer.execute(() -> {
                try {
                    OutputStream out = to.getOutputStream();
                    out.write((text + "\n").getBytes(StandardCharsets.UTF_8));
                    out.flush();
                } catch (IOException e) {
                    main.post(() -> lost(to));
                }
            });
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

    /** Osobny wątek: czeka na drugi telefon. Kolejne połączenia odrzuca. */
    private void accept(ServerSocket from) {
        while (!from.isClosed()) {
            try {
                Socket incoming = from.accept();
                main.post(() -> {
                    if (server != from || socket != null) {
                        quietly(incoming);
                        return;
                    }
                    socket = incoming;
                    begin(incoming);
                });
            } catch (IOException e) {
                return;
            }
        }
    }

    private void begin(Socket with) {
        writer = Executors.newSingleThreadExecutor();
        notifyListeners("open", new JSObject());
        new Thread(() -> {
            try {
                // Bez łączenia małych paczek: liczy się czas, a nie ilość danych.
                with.setTcpNoDelay(true);
                BufferedReader in = new BufferedReader(new InputStreamReader(with.getInputStream(), StandardCharsets.UTF_8));
                String line;
                while ((line = in.readLine()) != null) {
                    JSObject event = new JSObject();
                    event.put("text", line);
                    main.post(() -> { if (socket == with) notifyListeners("text", event); });
                }
            } catch (IOException e) {
                // Zerwane połączenie zgłaszamy niżej.
            }
            main.post(() -> lost(with));
        }).start();
    }

    private void lost(Socket which) {
        if (which != socket) return;
        dropConnection();
        notifyListeners("closed", new JSObject());
    }

    private void dropConnection() {
        Socket old = socket;
        socket = null;
        if (writer != null) writer.shutdown();
        writer = null;
        if (old != null) quietly(old);
    }

    private void stopAll() {
        dropConnection();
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

    /** Adres w Wi‑Fi albo we własnym hotspocie. */
    private static String address() {
        String other = null;
        try {
            for (NetworkInterface card : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!card.isUp() || card.isLoopback()) continue;
                for (InetAddress a : Collections.list(card.getInetAddresses())) {
                    if (!(a instanceof Inet4Address) || !a.isSiteLocalAddress()) continue;
                    if (card.getName().startsWith("wlan") || card.getName().startsWith("ap") || card.getName().startsWith("swlan")) return a.getHostAddress();
                    if (!card.getName().startsWith("rmnet")) other = a.getHostAddress();
                }
            }
        } catch (IOException e) {
            return null;
        }
        return other;
    }
}
