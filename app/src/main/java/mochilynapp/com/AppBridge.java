package mochilynapp.com;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.graphics.Color;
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

    private static class Out { Uri uri; ParcelFileDescriptor pfd; java.io.FileOutputStream os; File file; String name; String mime; String sub = ""; Notif.Lacak lk; long done, total; }

    AppBridge(MainActivity a, WebView w) { act = a; web = w; }

    private boolean bad(String t) { return t == null || !t.equals(token); }

    @JavascriptInterface public String info(String t) {
        if (bad(t)) return "";
        return "MochiLyn App " + "1.0.0" + " | " + (MochiEngine.ok ? MochiEngine.nInfo() : "mesin native tidak dimuat");
    }

    /** Cek pembaruan data situs + aplikasi sekarang (hasil berupa dialog / toast). */
    @JavascriptInterface public void checkUpdate(String t) { if (!bad(t)) act.runOnUiThread(() -> act.cekPembaruan(true)); }

    /** Tombol "Update data situs": cek + unduh data situs terbaru dari Supabase. muat=true: langsung muat ulang kalau ada yang baru. Hasil: window.__mochiData({aktif,dimuat,siap,galat}). */
    @JavascriptInterface public void checkData(String t, final boolean muat) { if (!bad(t)) act.runOnUiThread(() -> act.cekData(muat)); }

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
    @JavascriptInterface public void tema(String t, String bg, String ink, String card, String acc) {
        if (bad(t)) return;
        try { Tema.simpan(act, Color.parseColor(bg), Color.parseColor(ink), Color.parseColor(card), Color.parseColor(acc)); } catch (Throwable e) { /* abaikan */ }
    }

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
        return openOut(name, mime, "");
    }

    static boolean okSub(String sub) { return sub != null && sub.matches("[A-Za-z0-9_-]{1,40}"); }
    private static String rel(String sub) { return Environment.DIRECTORY_DOWNLOADS + "/" + FOLDER + (sub.isEmpty() ? "" : "/" + sub); }
    private static File dirLama(String sub) { File d = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), FOLDER); return sub.isEmpty() ? d : new File(d, sub); }

    /** Buka berkas keluaran di Download/MochiLynFile[/sub]; mengembalikan id keluaran ("" kalau gagal). */
    String openOut(String name, String mime, String sub) {
        try {
            Out o = new Out(); o.sub = sub == null ? "" : sub; o.name = bersih(name); o.mime = (mime == null || mime.isEmpty()) ? guessMime(o.name) : mime;
            ContentResolver cr = act.getContentResolver();
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, o.name);
                v.put(MediaStore.MediaColumns.MIME_TYPE, o.mime);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, rel(o.sub));
                o.uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (o.uri == null) return "";
                o.pfd = cr.openFileDescriptor(o.uri, "w");
            } else {
                File dir = dirLama(o.sub);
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
            if (o.lk != null) o.lk.selesai("Selesai  ·  Download/" + FOLDER + (o.sub.isEmpty() ? "" : "/" + o.sub), bukaIntent(o));
        } catch (Throwable e) { /* abaikan */ }
        return "Download/" + FOLDER + (o.sub.isEmpty() ? "" : "/" + o.sub) + "/" + o.name;
    }

    // ---------- Unduhan anime (streaming native) + daftar / putar / hapus ----------
    final Map<String, Boolean> dlBatal = new java.util.concurrent.ConcurrentHashMap<>();

    /** Mulai unduh: urlsJson = daftar alamat cadangan (dicoba berurutan sebelum byte pertama). Kabar balik: window.__mochiDlProg / __mochiDlEnd. */
    @JavascriptInterface public void dlStart(String t, String key, String urlsJson, String name, String sub) {
        if (bad(t) || key == null || !key.matches("[A-Za-z0-9_-]{1,60}") || !okSub(sub)) return;
        try {
            org.json.JSONArray a = new org.json.JSONArray(urlsJson);
            java.util.ArrayList<String> urls = new java.util.ArrayList<>();
            for (int i = 0; i < a.length() && i < 6; i++) { String u = a.optString(i, ""); if (u.matches("^https?://\\S{6,2000}$")) urls.add(u); }
            if (urls.isEmpty()) { act.kabarDlEnd(key, false, "tidak ada alamat unduhan"); return; }
            dlBatal.remove(key);
            act.dlNative(key, urls, name, sub);
        } catch (Throwable e) { act.kabarDlEnd(key, false, "alamat tidak valid"); }
    }

    @JavascriptInterface public void dlCancel(String t, String key) { if (!bad(t) && key != null) dlBatal.put(key, true); }

    /** Daftar berkas di Download/MochiLynFile/<sub>: [{id,name,size,t}] terbaru dulu. */
    @JavascriptInterface public String dlList(String t, String sub) {
        org.json.JSONArray arr = new org.json.JSONArray();
        if (bad(t) || !okSub(sub)) return "[]";
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                try (android.database.Cursor c = act.getContentResolver().query(MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                        new String[]{MediaStore.MediaColumns._ID, MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.MediaColumns.SIZE, MediaStore.MediaColumns.DATE_ADDED},
                        MediaStore.MediaColumns.RELATIVE_PATH + "=?", new String[]{rel(sub) + "/"}, MediaStore.MediaColumns.DATE_ADDED + " DESC")) {
                    while (c != null && c.moveToNext())
                        arr.put(new org.json.JSONObject().put("id", "m" + c.getLong(0)).put("name", c.getString(1)).put("size", c.getLong(2)).put("t", c.getLong(3)));
                }
            } else {
                File[] fs = dirLama(sub).listFiles();
                if (fs != null) {
                    java.util.Arrays.sort(fs, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
                    for (File f : fs) if (f.isFile()) arr.put(new org.json.JSONObject().put("id", "f" + f.getName()).put("name", f.getName()).put("size", f.length()).put("t", f.lastModified() / 1000));
                }
            }
        } catch (Throwable e) { /* kembalikan yang sudah terkumpul */ }
        return arr.toString();
    }

    /** Buka Pustaka Unduhan (layar asli: daftar + thumbnail + pemutar). */
    @JavascriptInterface public boolean dlOpen(String t, String sub) {
        if (bad(t) || !okSub(sub)) return false;
        act.runOnUiThread(() -> act.startActivity(new android.content.Intent(act, UnduhanActivity.class).putExtra("sub", sub)));
        return true;
    }

    /** Daftar berkas (tanpa token, untuk layar asli): [{id,name,size,t}] terbaru dulu. */
    static java.util.List<String[]> daftar(android.content.Context c, String sub) {
        java.util.List<String[]> out = new java.util.ArrayList<>();
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                try (android.database.Cursor q = c.getContentResolver().query(MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                        new String[]{MediaStore.MediaColumns._ID, MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.MediaColumns.SIZE, MediaStore.MediaColumns.DATE_ADDED},
                        MediaStore.MediaColumns.RELATIVE_PATH + "=?", new String[]{rel(sub) + "/"}, MediaStore.MediaColumns.DATE_ADDED + " DESC")) {
                    while (q != null && q.moveToNext()) out.add(new String[]{"m" + q.getLong(0), q.getString(1), String.valueOf(q.getLong(2)), String.valueOf(q.getLong(3))});
                }
            } else {
                File[] fs = dirLama(sub).listFiles();
                if (fs != null) {
                    java.util.Arrays.sort(fs, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
                    for (File f : fs) if (f.isFile()) out.add(new String[]{"f" + f.getName(), f.getName(), String.valueOf(f.length()), String.valueOf(f.lastModified() / 1000)});
                }
            }
        } catch (Throwable e) { /* kembalikan yang terkumpul */ }
        return out;
    }

    static Uri uriDari(String id, String sub) {
        try {
            if (id.charAt(0) == 'm' && Build.VERSION.SDK_INT >= 29) return android.content.ContentUris.withAppendedId(MediaStore.Downloads.EXTERNAL_CONTENT_URI, Long.parseLong(id.substring(1)));
            if (id.charAt(0) == 'f') { String n = id.substring(1); if (n.contains("/") || n.contains("..")) return null; File f = new File(dirLama(sub), n); return f.exists() ? Uri.fromFile(f) : null; }
        } catch (Throwable e) { /* abaikan */ }
        return null;
    }

    static boolean hapusBerkas(android.content.Context c, String id, String sub) {
        try {
            if (id.charAt(0) == 'm' && Build.VERSION.SDK_INT >= 29)
                return c.getContentResolver().delete(android.content.ContentUris.withAppendedId(MediaStore.Downloads.EXTERNAL_CONTENT_URI, Long.parseLong(id.substring(1))),
                    MediaStore.MediaColumns.RELATIVE_PATH + "=?", new String[]{rel(sub) + "/"}) > 0;
            if (id.charAt(0) == 'f') { String n = id.substring(1); if (n.contains("/") || n.contains("..")) return false; return new File(dirLama(sub), n).delete(); }
        } catch (Throwable e) { /* abaikan */ }
        return false;
    }

    /** Putar berkas unduhan di pemutar bawaan aplikasi. */
    @JavascriptInterface public boolean dlPlay(String t, String id, String name, String sub) {
        if (bad(t) || !okSub(sub) || id == null || id.length() < 2) return false;
        if (uriDari(id, sub) == null) return false;
        final String fi = id, fs = sub;
        act.runOnUiThread(() -> act.startActivity(new android.content.Intent(act, PlayerActivity.class).putExtra("id", fi).putExtra("sub", fs)));
        return true;
    }

    @JavascriptInterface public boolean dlDelete(String t, String id, String sub) {
        if (bad(t) || !okSub(sub) || id == null || id.length() < 2) return false;
        try {
            if (id.charAt(0) == 'm' && Build.VERSION.SDK_INT >= 29)
                return act.getContentResolver().delete(android.content.ContentUris.withAppendedId(MediaStore.Downloads.EXTERNAL_CONTENT_URI, Long.parseLong(id.substring(1))),
                    MediaStore.MediaColumns.RELATIVE_PATH + "=?", new String[]{rel(sub) + "/"}) > 0;
            if (id.charAt(0) == 'f') { String n = id.substring(1); if (n.contains("/") || n.contains("..")) return false; return new File(dirLama(sub), n).delete(); }
        } catch (Throwable e) { /* abaikan */ }
        return false;
    }

    /** Layani /__dl/<sub>/<id>/<nama>?k=token ke pemutar video (mendukung Range supaya bisa digeser). */
    android.webkit.WebResourceResponse lokal(android.webkit.WebResourceRequest r) {
        try {
            Uri u = r.getUrl();
            java.util.List<String> sg = u.getPathSegments();   // [__dl, sub, id, nama]
            if (bad(u.getQueryParameter("k")) || sg.size() < 3 || !okSub(sg.get(1))) return galat(403);
            String sub = sg.get(1), id = sg.get(2);
            ParcelFileDescriptor pfd; String mime = "video/mp4";
            if (id.charAt(0) == 'm' && Build.VERSION.SDK_INT >= 29) {
                Uri cu = android.content.ContentUris.withAppendedId(MediaStore.Downloads.EXTERNAL_CONTENT_URI, Long.parseLong(id.substring(1)));
                pfd = act.getContentResolver().openFileDescriptor(cu, "r");
                String m = act.getContentResolver().getType(cu); if (m != null && m.startsWith("video/")) mime = m;
            } else if (id.charAt(0) == 'f') {
                String n = id.substring(1); if (n.contains("/") || n.contains("..")) return galat(403);
                File f = new File(dirLama(sub), n); mime = guessMime(n);
                pfd = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
            } else return galat(404);
            if (pfd == null) return galat(404);
            final long len = pfd.getStatSize();
            long start = 0, end = len - 1; boolean part = false;
            String rg = r.getRequestHeaders().get("Range");
            if (rg != null) {
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("bytes=(\\d*)-(\\d*)").matcher(rg);
                if (m.find()) {
                    if (!m.group(1).isEmpty()) { start = Long.parseLong(m.group(1)); if (!m.group(2).isEmpty()) end = Math.min(end, Long.parseLong(m.group(2))); }
                    else if (!m.group(2).isEmpty()) { start = Math.max(0, len - Long.parseLong(m.group(2))); }
                    if (start > end || start >= len) { pfd.close(); return galat(416); }
                    part = true;
                }
            }
            final java.io.FileInputStream fis = new java.io.FileInputStream(pfd.getFileDescriptor());
            fis.getChannel().position(start);
            final long sisa = end - start + 1; final ParcelFileDescriptor pf = pfd;
            java.io.InputStream in = new java.io.InputStream() {
                long left = sisa;
                @Override public int read() throws java.io.IOException { byte[] b = new byte[1]; return read(b, 0, 1) < 0 ? -1 : (b[0] & 0xff); }
                @Override public int read(byte[] b, int o, int l) throws java.io.IOException { if (left <= 0) return -1; int n = fis.read(b, o, (int) Math.min(l, left)); if (n > 0) left -= n; return n; }
                @Override public int available() { return (int) Math.min(left, 1 << 20); }
                @Override public void close() { try { fis.close(); pf.close(); } catch (Throwable e) { /* abaikan */ } }
            };
            Map<String, String> h = new HashMap<>();
            h.put("Accept-Ranges", "bytes"); h.put("Content-Length", String.valueOf(sisa)); h.put("Cache-Control", "no-store");
            if (part) h.put("Content-Range", "bytes " + start + "-" + end + "/" + len);
            return new android.webkit.WebResourceResponse(mime, null, part ? 206 : 200, part ? "Partial Content" : "OK", h, in);
        } catch (Throwable e) { return galat(404); }
    }

    private static android.webkit.WebResourceResponse galat(int kode) {
        return new android.webkit.WebResourceResponse("text/plain", "utf-8", kode, "Error", new HashMap<String, String>(), new java.io.ByteArrayInputStream(new byte[0]));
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
