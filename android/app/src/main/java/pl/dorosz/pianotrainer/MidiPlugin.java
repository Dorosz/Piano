package pl.dorosz.pianotrainer;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.location.LocationManager;
import android.media.midi.MidiDevice;
import android.media.midi.MidiDeviceInfo;
import android.media.midi.MidiInputPort;
import android.media.midi.MidiManager;
import android.media.midi.MidiOutputPort;
import android.media.midi.MidiReceiver;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import android.os.SystemClock;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.widget.ArrayAdapter;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.json.JSONException;

/** Android: te same metody i zdarzenia co wtyczka w AppDelegate.swift. */
@CapacitorPlugin(
    name = "Midi",
    permissions = {
        @Permission(alias = "bluetooth", strings = { Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT }),
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION }) // tylko Android 11 i starsze
    }
)
public class MidiPlugin extends Plugin {

    private static final ParcelUuid MIDI_SERVICE = ParcelUuid.fromString("03B80E5A-EDE8-4B33-A751-6CE34EC4C700");
    private static final String LAST_PIANO = "ostatnie-pianino";
    private static final int MAX_FILE = 20 * 1024 * 1024;

    private static class Connection {
        MidiDevice device;
        String name;
        String address;
        final List<MidiOutputPort> sources = new ArrayList<>();
        final List<MidiInputPort> destinations = new ArrayList<>();
    }

    // Cały stan poniżej jest używany tylko na głównym wątku.
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<Integer, Connection> connections = new LinkedHashMap<>();
    private final Set<String> connecting = new HashSet<>();
    private final long[] lastNoteTime = new long[128];
    private final int[] lastNoteSource = new int[128];
    private MidiManager midi;
    private boolean started;
    private Runnable stopScan;

    // Metody dla JS

    @PluginMethod
    public void start(PluginCall call) {
        main.post(() -> {
            if (started) {
                call.resolve();
                return;
            }
            Context context = getContext();
            if (context.getPackageManager().hasSystemFeature(PackageManager.FEATURE_MIDI)) {
                midi = (MidiManager) context.getSystemService(Context.MIDI_SERVICE);
            }
            if (midi == null) {
                call.reject("Ten telefon nie obsługuje MIDI, więc nie połączy się z pianinem.");
                return;
            }
            started = true;
            midi.registerDeviceCallback(new MidiManager.DeviceCallback() {
                @Override
                public void onDeviceAdded(MidiDeviceInfo info) {
                    openWired(info);
                }

                @Override
                public void onDeviceRemoved(MidiDeviceInfo info) {
                    detach(info.getId());
                }
            }, main);
            for (MidiDeviceInfo info : midi.getDevices()) openWired(info);
            reconnect();
            call.resolve();
        });
    }

    @PluginMethod
    public void listDevices(PluginCall call) {
        main.post(() -> {
            JSArray destinations = new JSArray();
            for (Connection c : connections.values()) if (!c.destinations.isEmpty()) destinations.put(c.name);
            JSObject result = new JSObject();
            result.put("sources", sourceNames());
            result.put("destinations", destinations);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void send(PluginCall call) {
        JSArray values = call.getArray("bytes");
        if (values == null || values.length() == 0 || values.length() > 256) {
            call.reject("Nieprawidłowy komunikat MIDI.");
            return;
        }
        byte[] bytes = new byte[values.length()];
        try {
            for (int i = 0; i < bytes.length; i++) {
                int value = values.getInt(i);
                if (value < 0 || value > 255) throw new JSONException("zakres");
                bytes[i] = (byte) value;
            }
        } catch (JSONException e) {
            call.reject("Nieprawidłowy komunikat MIDI.");
            return;
        }
        main.post(() -> {
            List<MidiInputPort> all = new ArrayList<>();
            List<MidiInputPort> pianos = new ArrayList<>();
            for (Connection c : connections.values()) {
                all.addAll(c.destinations);
                if (isPiano(c.name)) pianos.addAll(c.destinations);
            }
            List<MidiInputPort> targets = pianos.isEmpty() ? all : pianos;
            if (targets.isEmpty()) {
                call.reject("Nie widzę pianina.");
                return;
            }
            try {
                for (MidiInputPort port : targets) port.send(bytes, 0, bytes.length);
                call.resolve();
            } catch (IOException e) {
                call.reject("Nie udało się wysłać MIDI.");
            }
        });
    }

    @PluginMethod
    public void showBluetoothPairing(PluginCall call) {
        if (midi == null || bluetooth() == null) {
            call.reject("Ten telefon nie obsługuje MIDI przez Bluetooth.");
            return;
        }
        if (getPermissionState(bluetoothPermission()) != PermissionState.GRANTED) {
            requestPermissionForAlias(bluetoothPermission(), call, "bluetoothPermissionResult");
        } else {
            main.post(() -> openPairing(call));
        }
    }

    @PermissionCallback
    private void bluetoothPermissionResult(PluginCall call) {
        if (getPermissionState(bluetoothPermission()) == PermissionState.GRANTED) {
            main.post(() -> openPairing(call));
        } else {
            call.reject("Bez zgody na urządzenia w pobliżu nie znajdę pianina. Włącz ją w ustawieniach aplikacji.");
        }
    }

    @PluginMethod
    public void pickFile(PluginCall call) {
        // Typ */*, bo Android nie zna rozszerzenia .musicxml i wyszarzyłby takie pliki.
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        startActivityForResult(call, intent, "filePicked");
    }

    @ActivityCallback
    private void filePicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve();
            return;
        }
        Uri uri = data.getData();
        new Thread(() -> {
            try {
                JSObject file = new JSObject();
                file.put("name", fileName(uri));
                file.put("base64", Base64.encodeToString(read(uri), Base64.NO_WRAP));
                call.resolve(file);
            } catch (Exception e) {
                call.reject("Nie udało się odczytać pliku.");
            }
        }).start();
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String name = call.getString("name");
        String mime = call.getString("mime", "application/octet-stream");
        String base64 = call.getString("base64");
        if (name == null || base64 == null) {
            call.reject("Nieprawidłowy plik.");
            return;
        }
        try {
            File folder = new File(getContext().getCacheDir(), "udostepnione");
            if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("folder");
            File file = new File(folder, new File(name).getName());
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(Base64.decode(base64, Base64.DEFAULT));
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri);
            send.setClipData(ClipData.newRawUri(name, uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(send, name));
            call.resolve();
        } catch (IOException | IllegalArgumentException e) {
            call.reject("Nie udało się udostępnić pliku.");
        }
    }

    private byte[] read(Uri uri) throws IOException {
        try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
            if (in == null) throw new IOException("brak pliku");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            for (int n = in.read(buffer); n >= 0; n = in.read(buffer)) {
                out.write(buffer, 0, n);
                if (out.size() > MAX_FILE) throw new IOException("za duży plik");
            }
            return out.toByteArray();
        }
    }

    private String fileName(Uri uri) {
        String[] columns = { OpenableColumns.DISPLAY_NAME };
        try (Cursor cursor = getContext().getContentResolver().query(uri, columns, null, null, null)) {
            if (cursor != null && cursor.moveToFirst() && cursor.getString(0) != null) return cursor.getString(0);
        }
        return "utwór";
    }

    // Połączenia

    private void openWired(MidiDeviceInfo info) {
        // Bluetooth otwiera connect(), a porty wirtualne należą do innych aplikacji.
        if (info.getType() != MidiDeviceInfo.TYPE_USB || connections.containsKey(info.getId())) return;
        midi.openDevice(info, device -> attach(device, null), main);
    }

    private void attach(MidiDevice device, String address) {
        if (device == null) return;
        int id = device.getInfo().getId();
        if (connections.containsKey(id)) return;
        Connection c = new Connection();
        c.device = device;
        c.address = address;
        Bundle properties = device.getInfo().getProperties();
        String name = properties.getString(MidiDeviceInfo.PROPERTY_NAME);
        c.name = name == null || name.isEmpty() ? "MIDI" : name;
        connections.put(id, c);
        for (int i = 0; i < device.getInfo().getOutputPortCount(); i++) {
            MidiOutputPort port = device.openOutputPort(i);
            if (port == null) continue;
            port.connect(new Receiver(id));
            c.sources.add(port);
        }
        for (int i = 0; i < device.getInfo().getInputPortCount(); i++) {
            MidiInputPort port = device.openInputPort(i);
            if (port != null) c.destinations.add(port);
        }
        devicesChanged();
    }

    private void detach(int id) {
        Connection c = connections.remove(id);
        if (c == null) return;
        try {
            for (MidiOutputPort port : c.sources) port.close();
            for (MidiInputPort port : c.destinations) port.close();
            c.device.close();
        } catch (IOException ignored) {
            // Urządzenia już nie ma.
        }
        devicesChanged();
    }

    private void devicesChanged() {
        JSObject data = new JSObject();
        data.put("names", sourceNames());
        notifyListeners("devicesChanged", data);
    }

    private JSArray sourceNames() {
        JSArray names = new JSArray();
        for (Connection c : connections.values()) if (!c.sources.isEmpty()) names.put(c.name);
        return names;
    }

    private static boolean isPiano(String name) {
        String n = name.toLowerCase(Locale.ROOT);
        return n.contains("fp-") || n.contains("roland");
    }

    /** Wołane przez Androida na jego własnym wątku. */
    private class Receiver extends MidiReceiver {

        private final MidiParser parser;

        Receiver(int source) {
            parser = new MidiParser((status, data1, data2) -> {
                long time = SystemClock.uptimeMillis();
                main.post(() -> deliver(source, time, status, data1, data2));
            });
        }

        @Override
        public void onSend(byte[] bytes, int offset, int count, long timestamp) {
            parser.parse(bytes, offset, count);
        }
    }

    private void deliver(int source, long time, int status, int data1, int data2) {
        if ((status & 0xf0) == 0x90 && data2 > 0) {
            // Pianino połączone naraz przez USB i Bluetooth przysyła każdą nutę dwa razy.
            if (lastNoteTime[data1] > 0 && lastNoteSource[data1] != source && time - lastNoteTime[data1] < 30) return;
            lastNoteTime[data1] = time;
            lastNoteSource[data1] = source;
        }
        JSObject data = new JSObject();
        data.put("status", status);
        data.put("data1", data1);
        data.put("data2", data2);
        notifyListeners("midi", data);
    }

    // Bluetooth. Android nie ma gotowego okna parowania MIDI, więc pokazujemy własną listę.

    private static String bluetoothPermission() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? "bluetooth" : "location";
    }

    private BluetoothAdapter bluetooth() {
        if (!getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)) return null;
        BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return manager == null ? null : manager.getAdapter();
    }

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences("midi", Context.MODE_PRIVATE);
    }

    @SuppressLint("MissingPermission")
    private void openPairing(PluginCall call) {
        BluetoothLeScanner scanner = bluetooth().getBluetoothLeScanner();
        if (!bluetooth().isEnabled() || scanner == null) {
            call.reject("Włącz Bluetooth w telefonie i spróbuj ponownie.");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            LocationManager location = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
            if (!location.isLocationEnabled()) {
                call.reject("Na tym Androidzie szukanie pianina wymaga włączonej lokalizacji w telefonie.");
                return;
            }
        }
        if (stopScan != null) stopScan.run();

        List<BluetoothDevice> found = new ArrayList<>();
        ArrayAdapter<String> names = new ArrayAdapter<>(getActivity(), android.R.layout.simple_list_item_1);
        ScanCallback scan = new ScanCallback() {
            @Override
            public void onScanResult(int type, ScanResult result) {
                ScanRecord record = result.getScanRecord();
                String name = record == null ? null : record.getDeviceName();
                if (name == null) name = result.getDevice().getName();
                boolean isMidi = record != null && record.getServiceUuids() != null && record.getServiceUuids().contains(MIDI_SERVICE);
                if (found.contains(result.getDevice()) || (!isMidi && (name == null || !isPiano(name)))) return;
                found.add(result.getDevice());
                names.add(name == null ? "Urządzenie MIDI" : name);
            }

            @Override
            public void onScanFailed(int error) {
                main.post(() -> message("Nie udało się rozpocząć szukania (błąd " + error + "). Wyłącz i włącz Bluetooth."));
            }
        };
        stopScan = () -> {
            stopScan = null;
            if (bluetooth().isEnabled()) scanner.stopScan(scan);
        };
        AlertDialog dialog = new AlertDialog.Builder(getActivity())
            .setTitle("Szukam pianina… Włącz je i dotknij nazwy, gdy się pojawi")
            .setAdapter(names, (d, which) -> connect(found.get(which), true))
            .setNegativeButton("Zamknij", null)
            .setOnDismissListener(d -> { if (stopScan != null) stopScan.run(); })
            .create();
        scanner.startScan(null, new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), scan);
        dialog.show();
        call.resolve();
    }

    private void connect(BluetoothDevice device, boolean chosen) {
        String address = device.getAddress();
        for (Connection c : connections.values()) if (address.equals(c.address)) return;
        if (!connecting.add(address)) return;
        midi.openBluetoothDevice(device, opened -> {
            connecting.remove(address);
            if (opened != null) {
                attach(opened, address);
                preferences().edit().putString(LAST_PIANO, address).apply();
            } else if (chosen) {
                message("Nie udało się połączyć. Sprawdź, czy pianino nie jest połączone z innym telefonem.");
            }
        }, main);
    }

    private void message(String text) {
        new AlertDialog.Builder(getActivity()).setMessage(text).setPositiveButton("OK", null).show();
    }

    /** Ostatnio używane pianino łączymy sami, tak jak robi to iOS. */
    private void reconnect() {
        String address = preferences().getString(LAST_PIANO, null);
        if (!started || address == null || getPermissionState(bluetoothPermission()) != PermissionState.GRANTED) return;
        BluetoothAdapter adapter = bluetooth();
        if (adapter != null && adapter.isEnabled()) connect(adapter.getRemoteDevice(address), false);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        main.post(this::reconnect);
    }

    @Override
    protected void handleOnDestroy() {
        if (stopScan != null) stopScan.run();
        for (Integer id : new ArrayList<>(connections.keySet())) detach(id);
        super.handleOnDestroy();
    }
}
