package mochilynapp.com;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.WebView;

import java.io.File;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Objek JavaScript "MochiApp" (hanya untuk halaman asli aplikasi). Semua pemanggilan wajib menyertakan token acak per proses. */
public class AppBridge {
    public static final String FOLDER = "MochiLynFile";
    private final MainActivity act;
    private final WebView web;
    public final String token = java.util.UUID.randomUUID().toString().replace("-", "");
    private final ExecutorService pool = Executors.newSingleThreadExecutor();
    private final Map<String, Out> outs = new HashMap<>();

    private static class Out { Uri uri; ParcelFileDescriptor pfd; java.io.FileOutputStream os; File file; String name; String mime; Notif.Lacak lk; long done, total; }

    AppBridge(MainActivity a, WebView w) { act = a; web = w; }

    private boolean bad(String t) { return t == null || !t.equals(token); }

    @JavascriptInterface public String info(String t) {
        if (bad(t)) return "";
        return "MochiLyn App " + "1.0.0" + " | " + (MochiEngine.ok ? MochiEngine.nInfo() : "mesin native tidak dimuat");
    }

    /** Cek pembaruan data situs + aplikasi sekarang (hasil berupa dialog / toast). */
    @JavascriptInterface public void checkUpdate(String t) { if (!bad(t)) act.runOnUiThread(() -> act.cekPembaruan(true)); }

    /** {"versi":"1.0.6","situs":"situs #12"} */
    @JavascriptInterface public String appInfo(String t) { return bad(t) ? "{}" : act.infoJson(); }

    /** Cek rilis terbaru di GitHub; hasil ke window.__mochiUpd(json): {ok, versi, build, url, nama} atau {ok:false}. */
    @JavascriptInterface public void checkApp(String t) {
        if (bad(t)) return;
        new Thread(() -> {
            org.json.JSONObject r = act.infoRilis();
            String js; try { js = (r == null ? new org.json.JSONObject().put("ok", false).put("m", act.galatRilis) : r.put("ok", true)).toString(); } catch (Throwable e) { js = "{\"ok\":false}"; }
            final String out = js;
            act.runOnUiThread(() -> web.evaluateJavascript("window.__mochiUpd&&window.__mochiUpd(" + out + ")", null));
        }).start();
    }

    /** Unduh APK terbaru di dalam aplikasi (progres di notifikasi + window.__mochiUpdProg), lalu buka pemasang. Hanya dari rilis MochiLynApp. */
    @JavascriptInterface public void downloadApp(String t, final String url) {
        if (bad(t) || url == null || !url.matches("^https://github\\.com/motionlyn/MochiLynApp/releases/download/[\\w.\\-]+/[\\w.\\-]+\\.apk$")) return;
        act.runOnUiThread(() -> act.unduhApk(url));
    }

    /** Warna status bar / bilah navigasi mengikuti tema situs (hex #RRGGBB). */
    @JavascriptInterface public void barColor(String t, final String hex) {
        if (bad(t) || hex == null || !hex.matches("^#[0-9a-fA-F]{6}$")) return;
        act.runOnUiThread(() -> act.setBars(android.graphics.Color.parseColor(hex), true));
    }

    @JavascriptInterface public boolean chessReady(String t) { return !bad(t) && MochiEngine.ok; }

    /** Mulai berpikir di thread terpisah; hasil dikirim ke window.__mochiChess(id, "uci|skor|depth|node|jenis"). */
    @JavascriptInterface public void chessThink(String t, final int id, final String start, final String moves, final int depth, final int timeMs,
                                                final int noise, final double lengah, final boolean easy, final String bonus) {
        if (bad(t)) return;
        pool.execute(() -> {
            String r = "";
            try { if (MochiEngine.ok) r = MochiEngine.nChessThink(start, moves, depth, timeMs, noise, lengah, easy, bonus); } catch (Throwable e) { r = ""; }
            final String res = r == null ? "" : r;
            act.runOnUiThread(() -> web.evaluateJavascript("window.__mochiChess&&window.__mochiChess(" + id + "," + org.json.JSONObject.quote(res) + ")", null));
        });
    }

    @JavascriptInterface public void chessStop(String t) { if (!bad(t) && MochiEngine.ok) { try { MochiEngine.nChessStop(); } catch (Throwable e) { /* abaikan */ } } }

    private static String bersih(String n) {
        String s = n == null ? "" : n.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        if (s.isEmpty() || s.startsWith(".")) s = "MochiLyn_" + System.currentTimeMillis();
        return s.length() > 100 ? s.substring(s.length() - 100) : s;
    }

    /** Buka berkas keluaran di Download/MochiLynFile (+ notifikasi progres). Hasil: id sesi unduhan, atau "" kalau gagal. */
    @JavascriptInterface public String saveOpen(String t, String name, String mime) {
        if (bad(t)) return "";
        try {
            Out o = new Out(); o.name = bersih(name); o.mime = (mime == null || mime.isEmpty()) ? guessMime(o.name) : mime;
            ContentResolver cr = act.getContentResolver();
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, o.name);
                v.put(MediaStore.MediaColumns.MIME_TYPE, o.mime);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + FOLDER);
                o.uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (o.uri == null) return "";
                o.pfd = cr.openFileDescriptor(o.uri, "w");
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), FOLDER);
                if (!dir.exists() && !dir.mkdirs()) return "";
                o.file = new File(dir, o.name);
                o.pfd = ParcelFileDescriptor.open(o.file, ParcelFileDescriptor.MODE_READ_WRITE | ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE);
            }
            if (o.pfd == null) return "";
            o.os = new java.io.FileOutputStream(o.pfd.getFileDescriptor());
            o.lk = new Notif.Lacak(act, o.name);
            String id = java.util.UUID.randomUUID().toString();
            synchronized (outs) { outs.put(id, o); }
            return id;
        } catch (Throwable e) { return ""; }
    }

    /** Ukuran total (byte) supaya notifikasi bisa menampilkan persentase. */
    @JavascriptInterface public void saveTotal(String t, String id, double total) {
        if (bad(t)) return;
        setTotal(id, (long) total);
    }

    void setTotal(String id, long total) { synchronized (outs) { Out o = outs.get(id); if (o != null) { o.total = total; if (o.lk != null) o.lk.naik(o.done, o.total); } } }

    Notif.Lacak lacakOf(String id) { synchronized (outs) { Out o = outs.get(id); return o == null ? null : o.lk; } }

    /** Tulis satu potongan base64 (panjang kelipatan 4 kecuali yang terakhir). */
    @JavascriptInterface public boolean saveChunk(String t, String id, String b64) {
        if (bad(t)) return false;
        Out o; synchronized (outs) { o = outs.get(id); }
        if (o == null || o.pfd == null) return false;
        try {
            boolean ok = false;
            if (MochiEngine.ok) { try { o.os.flush(); if (MochiEngine.nWriteB64(o.pfd.getFd(), b64) >= 0) ok = true; } catch (Throwable e) { /* jatuh ke Java */ } }
            if (!ok) o.os.write(android.util.Base64.decode(b64, android.util.Base64.DEFAULT));
            o.done += (long) b64.length() * 3 / 4;
            if (o.lk != null) o.lk.naik(o.done, o.total);
            return true;
        } catch (Throwable e) { return false; }
    }

    @JavascriptInterface public String saveClose(String t, String id, boolean sukses) {
        if (bad(t)) return "";
        Out o; synchronized (outs) { o = outs.remove(id); }
        if (o == null) return "";
        try { if (o.pfd != null) o.pfd.close(); } catch (Throwable e) { /* abaikan */ }
        try {
            if (!sukses) {
                if (o.uri != null) act.getContentResolver().delete(o.uri, null, null); else if (o.file != null) o.file.delete();
                if (o.lk != null) o.lk.gagal("Unduhan gagal");
                return "";
            }
            if (o.file != null) android.media.MediaScannerConnection.scanFile(act, new String[]{o.file.getAbsolutePath()}, new String[]{o.mime}, null);
            if (o.lk != null) o.lk.selesai("Selesai  ·  Download/" + FOLDER, bukaIntent(o));
        } catch (Throwable e) { /* abaikan */ }
        return "Download/" + FOLDER + "/" + o.name;
    }

    /** Ketuk notifikasi selesai = buka berkasnya. */
    private android.app.PendingIntent bukaIntent(Out o) {
        try {
            Uri u = o.uri != null ? o.uri : androidx.core.content.FileProvider.getUriForFile(act, act.getPackageName() + ".fp", o.file);
            android.content.Intent in = new android.content.Intent(android.content.Intent.ACTION_VIEW).setDataAndType(u, o.mime)
                .addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION | android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            return android.app.PendingIntent.getActivity(act, o.lk == null ? 0 : o.lk.id, in, android.app.PendingIntent.FLAG_IMMUTABLE | android.app.PendingIntent.FLAG_UPDATE_CURRENT);
        } catch (Throwable e) { return null; }
    }

    java.io.OutputStream streamOf(String id) { synchronized (outs) { Out o = outs.get(id); return o == null ? null : o.os; } }

    /** Unduhan dari URL http(s) biasa (tanpa blob). Hasil lewat window.__mochiSaved(nama, ok). */
    @JavascriptInterface public void saveUrl(String t, final String url, final String name, final String mime) {
        if (bad(t) || url == null || !url.matches("(?i)^https?://.+")) return;
        act.fetchToFolder(url, bersih(name), mime);
    }

    @JavascriptInterface public void toast(String t, final String msg) {
        if (bad(t)) return;
        act.runOnUiThread(() -> android.widget.Toast.makeText(act, msg == null ? "" : msg, android.widget.Toast.LENGTH_SHORT).show());
    }

    static String guessMime(String name) {
        String ext = MimeTypeMap.getFileExtensionFromUrl(name.replace(" ", "_"));
        String m = ext == null ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext.toLowerCase());
        return m == null ? "application/octet-stream" : m;
    }
}
