package uk.mcnl.openkeys;

import android.content.Context;
import android.media.midi.MidiDevice;
import android.media.midi.MidiDeviceInfo;
import android.media.midi.MidiManager;
import android.media.midi.MidiOutputPort;
import android.media.midi.MidiReceiver;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/**
 * Reads MIDI keyboards (USB adapters included) with Android's MIDI API and passes their bytes to the
 * page, which presents them as Web MIDI (src/core/input/midi/android.ts). A WebView has no Web MIDI.
 * Only input: the page's "play through the keyboard" output is not offered here.
 */
final class MidiBridge {
    private final MidiManager manager;
    private final WebView web;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<Integer, MidiDevice> open = new HashMap<>();
    private boolean started;

    private final MidiManager.DeviceCallback callback = new MidiManager.DeviceCallback() {
        @Override
        public void onDeviceAdded(MidiDeviceInfo info) {
            openDevice(info);
            call("devicesChanged()");
        }

        @Override
        public void onDeviceRemoved(MidiDeviceInfo info) {
            MidiDevice device = open.remove(info.getId());
            if (device != null) closeQuietly(device);
            call("devicesChanged()");
        }
    };

    MidiBridge(Context context, WebView web) {
        this.manager = (MidiManager) context.getSystemService(Context.MIDI_SERVICE);
        this.web = web;
    }

    /** JSON for the page: one entry per port a keyboard sends on. Called on the page's thread. */
    @SuppressWarnings("deprecation") // getDevicesForTransport is Android 13+; getDevices still works.
    String devices() {
        JSONArray list = new JSONArray();
        if (manager == null) return list.toString();
        try {
            for (MidiDeviceInfo info : manager.getDevices()) {
                Bundle p = info.getProperties();
                String name = p.getString(MidiDeviceInfo.PROPERTY_NAME, "MIDI keyboard");
                String maker = p.getString(MidiDeviceInfo.PROPERTY_MANUFACTURER, "");
                int ports = info.getOutputPortCount();
                for (int i = 0; i < ports; i++) {
                    list.put(new JSONObject()
                            .put("id", id(info, i))
                            .put("name", ports > 1 ? name + " " + (i + 1) : name)
                            .put("manufacturer", maker));
                }
            }
        } catch (JSONException e) {
            // A string or number never fails to go into JSON.
        }
        return list.toString();
    }

    /** Opens every keyboard now and each one plugged in later. */
    @SuppressWarnings("deprecation")
    void start() {
        main.post(() -> {
            if (started || manager == null) return;
            started = true;
            manager.registerDeviceCallback(callback, main);
            for (MidiDeviceInfo info : manager.getDevices()) openDevice(info);
        });
    }

    void close() {
        if (started && manager != null) manager.unregisterDeviceCallback(callback);
        started = false;
        for (MidiDevice device : open.values()) closeQuietly(device);
        open.clear();
    }

    private void openDevice(MidiDeviceInfo info) {
        if (info.getOutputPortCount() == 0 || open.containsKey(info.getId())) return;
        manager.openDevice(info, device -> {
            if (device == null) return;
            if (!started) {
                closeQuietly(device);
                return;
            }
            open.put(info.getId(), device);
            for (int i = 0; i < info.getOutputPortCount(); i++) {
                MidiOutputPort port = device.openOutputPort(i);
                if (port != null) port.connect(new Receiver(id(info, i)));
            }
        }, main);
    }

    private static String id(MidiDeviceInfo info, int port) {
        return info.getId() + "-" + port;
    }

    private void call(String js) {
        main.post(() -> web.evaluateJavascript("window.__openkeysAndroid && window.__openkeysAndroid." + js, null));
    }

    private static void closeQuietly(MidiDevice device) {
        try {
            device.close();
        } catch (IOException e) {
            // Already gone (unplugged).
        }
    }

    private final class Receiver extends MidiReceiver {
        private final String id;

        Receiver(String id) {
            this.id = id;
        }

        @Override
        public void onSend(byte[] data, int offset, int count, long timestamp) {
            StringBuilder bytes = new StringBuilder(count * 4);
            for (int i = 0; i < count; i++) {
                if (i > 0) bytes.append(',');
                bytes.append(data[offset + i] & 0xff);
            }
            // How long ago the keyboard sent it (timestamp is System.nanoTime), so judging uses when the key went down.
            long ageMs = timestamp > 0 ? Math.max(0, Math.min(1000, (System.nanoTime() - timestamp) / 1_000_000)) : 0;
            call("midi('" + id + "',[" + bytes + "]," + ageMs + ")");
        }
    }
}
