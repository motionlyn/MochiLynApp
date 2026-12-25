package mochilynapp.com;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.webkit.WebViewAssetLoader;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/index.html";
    private static final int REQ_FILE = 71, REQ_PERM = 72, REQ_NOTIF = 73;

    private WebView web;
    private FrameLayout root;
    private View kustom; private WebChromeClient.CustomViewCallback kustomCb;

    private void tutupKustom() {
        if (kustom == null) return;
        root.removeView(kustom); kustom = null;
        web.setVisibility(View.VISIBLE);
        setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        imersif(false);
        if (kustomCb != null) { try { kustomCb.onCustomViewHidden(); } catch (Throwable e) { /* abaikan */ } kustomCb = null; }
    }

    private void imersif(boolean on) {
        View d = getWindow().getDecorView();
        d.setSystemUiVisibility(on ? (View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY) : View.SYSTEM_UI_FLAG_VISIBLE);
    }

    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f && kustom != null) imersif(true); }

    /** Tombol Home saat layar penuh -> jendela mengambang (Android 8+). */
    @Override protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (kustom != null && Build.VERSION.SDK_INT >= 26) {
            try { enterPictureInPictureMode(new android.app.PictureInPictureParams.Builder().setAspectRatio(new android.util.Rational(16, 9)).build()); } catch (Throwable e) { /* abaikan */ }
        }
    }
    private AppBridge bridge;
    private WebViewAssetLoader loader;
    private ValueCallback<Uri[]> fileCb;
    private PermissionRequest pendingPerm;
    private Ota ota;
    private final android.os.Handler ui = new android.os.Handler(android.os.Looper.getMainLooper());
    private boolean cekJalan = false;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        root = new FrameLayout(this);
        root.setBackgroundColor(0xFF3A0F2E);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);

        ota = new Ota(this);
        final WebViewAssetLoader.AssetsPathHandler bawaan = new WebViewAssetLoader.AssetsPathHandler(this);
        // data situs: hasil pembaruan dari website (Ota) dulu, kalau tidak ada pakai yang dibundel di APK
        loader = new WebViewAssetLoader.Builder().setDomain(HOST).addPathHandler("/", path -> {
            WebResourceResponse r = ota.buka(path);
            return r != null ? r : bawaan.handle(path);
        }).build();
        bridge = new AppBridge(this, web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setUserAgentString(s.getUserAgentString() + " MochiLynApp/1.0");
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        if (Build.VERSION.SDK_INT >= 26) web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        web.setBackgroundColor(0xFF3A0F2E);
        // warna bilah terakhir (mengikuti tema situs) supaya tidak berkedip ungu saat aplikasi dibuka
        try { int c = getSharedPreferences("mochi", MODE_PRIVATE).getInt("bar", 0); if (c != 0) setBars(c, false); } catch (Throwable e) { /* abaikan */ }
        web.addJavascriptInterface(bridge, "MochiApp");

        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                if (u.getPath() != null && u.getPath().startsWith("/__dl/")) return bridge.lokal(r);   // video hasil unduhan (dengan Range)
                WebResourceResponse res = loader.shouldInterceptRequest(u);
                String p = u.getPath();
                if (res != null && ("/".equals(p) || "/index.html".equals(p))) return suntikHtml(res);
                return res;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (HOST.equals(u.getHost())) return false;
                String sc = u.getScheme() == null ? "" : u.getScheme();
                if (sc.equals("blob") || sc.equals("data") || sc.equals("about")) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Throwable e) { /* tidak ada aplikasi */ }
                return true;
            }
            @Override public void onPageStarted(WebView v, String url, Bitmap f) { super.onPageStarted(v, url, f); }
        });

        web.setWebChromeClient(new WebChromeClient() {
            // poster bawaan Android (ikon putar abu-abu besar) diganti kosong; website memasang poster sendiri
            @Override public android.graphics.Bitmap getDefaultVideoPoster() { return android.graphics.Bitmap.createBitmap(1, 1, android.graphics.Bitmap.Config.ARGB_8888); }
            // Tombol layar penuh / Landscape pada pemutar situs (requestFullscreen) -> layar penuh sungguhan + landscape
            @Override public void onShowCustomView(View v, CustomViewCallback cb) {
                if (kustom != null) { cb.onCustomViewHidden(); return; }
                kustom = v; kustomCb = cb;
                v.setBackgroundColor(0xFF000000);
                root.addView(v, new FrameLayout.LayoutParams(-1, -1));
                web.setVisibility(View.INVISIBLE);
                setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                imersif(true);
            }
            @Override public void onHideCustomView() { tutupKustom(); }
            @Override public View getVideoLoadingProgressView() { return new View(MainActivity.this); }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                try { startActivityForResult(p.createIntent(), REQ_FILE); } catch (Throwable e) { fileCb = null; return false; }
                return true;
            }
            @Override public void onPermissionRequest(final PermissionRequest req) {
                runOnUiThread(() -> {
                    boolean mic = false;
                    for (String r : req.getResources()) if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) mic = true;
                    if (!mic) { req.deny(); return; }
                    if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                        pendingPerm = req; requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_PERM);
                    } else req.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                });
            }
        });

        web.setDownloadListener((url, ua, cd, mime, len) -> {
            String name = android.webkit.URLUtil.guessFileName(url, cd, mime);
            if (url.startsWith("blob:")) {
                web.evaluateJavascript("window.__mochiBlob&&window.__mochiBlob(" + org.json.JSONObject.quote(url) + "," + org.json.JSONObject.quote(name) + "," + org.json.JSONObject.quote(mime == null ? "" : mime) + ")", null);
            } else if (url.startsWith("data:")) {
                web.evaluateJavascript("window.__mochiBlob&&window.__mochiBlob(" + org.json.JSONObject.quote(url) + "," + org.json.JSONObject.quote(name) + "," + org.json.JSONObject.quote(mime == null ? "" : mime) + ")", null);
            } else {
                final String nm = name;
                new android.app.AlertDialog.Builder(this).setTitle("Unduh file ini?").setMessage(nm + "\n\nDisimpan di Download/" + AppBridge.FOLDER)
                    .setPositiveButton("Ya, unduh", (d, w) -> fetchToFolder(url, nm, mime)).setNegativeButton("Batal", null).show();
            }
        });

        Notif.init(this);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
        else if (Build.VERSION.SDK_INT >= 23 && Build.VERSION.SDK_INT <= 28 && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_NOTIF);

        if (b == null) loadHome(); else { versiHalaman = ota.versiAktif(); web.restoreState(b); }
        ui.postDelayed(this::cekPembaruan, 4000);
    }

    private volatile String versiHalaman = "", versiDialog = "";
    private volatile boolean dataJalan = false;

    /** Muat halaman utama dan catat versi data situs yang sedang ditampilkan. */
    void loadHome() { versiHalaman = ota.versiAktif(); if (web != null) web.loadUrl(HOME); }

    /** Tombol "Update data situs": cek Supabase, unduh kalau ada versi baru; muat=true -> langsung muat ulang halaman bila ada data yang lebih baru dari yang tampil. */
    void cekData(final boolean muat) {
        if (dataJalan) return;
        dataJalan = true;
        new Thread(() -> {
            final Ota.Hasil h; synchronized (ota) { h = ota.perbarui(); } ota.catatCek();
            final String akt = ota.versiAktif(), dim = versiHalaman;
            final boolean siap = !akt.equals(dim);
            dataJalan = false;
            runOnUiThread(() -> {
                if (web == null) return;
                if (muat && siap && h.galat.isEmpty()) {
                    android.widget.Toast.makeText(this, "Memuat data " + akt + "…", android.widget.Toast.LENGTH_SHORT).show();
                    loadHome(); return;
                }
                try {
                    web.evaluateJavascript("window.__mochiData&&window.__mochiData(" + new org.json.JSONObject().put("aktif", akt).put("dimuat", dim).put("siap", siap).put("galat", h.galat).toString() + ")", null);
                } catch (Throwable e) { /* abaikan */ }
            });
        }).start();
    }

    /** Samakan status bar, bilah navigasi, dan latar dengan warna tema situs. */
    void setBars(int c, boolean simpan) {
        c = 0xFF000000 | c;
        try {
            getWindow().setStatusBarColor(c);
            getWindow().setNavigationBarColor(c);
            if (root != null) root.setBackgroundColor(c);
            if (web != null) web.setBackgroundColor(c);
            double lum = (0.299 * android.graphics.Color.red(c) + 0.587 * android.graphics.Color.green(c) + 0.114 * android.graphics.Color.blue(c)) / 255.0;
            if (Build.VERSION.SDK_INT >= 23) {
                View d = getWindow().getDecorView();
                int f = d.getSystemUiVisibility();
                int terang = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | (Build.VERSION.SDK_INT >= 26 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
                d.setSystemUiVisibility(lum > 0.6 ? (f | terang) : (f & ~terang));
            }
            if (simpan) getSharedPreferences("mochi", MODE_PRIVATE).edit().putInt("bar", c).apply();
        } catch (Throwable e) { /* abaikan */ }
    }

    /** Pembaruan: (1) data situs dari www.hiurakyuu.web.id, (2) cek APK baru (rilis MochiLyn App), diunduh dan dipasang di dalam aplikasi. Otomatis tiap buka aplikasi (maks. 1x / 20 menit); manual lewat window.mochiCekUpdate(). */
    void cekPembaruan() { cekPembaruan(false); }
    void cekPembaruan(final boolean manual) {
        if (cekJalan || web == null) return;
        if (!manual && System.currentTimeMillis() - ota.terakhirCek() < 20 * 60 * 1000L) return;
        cekJalan = true;
        new Thread(() -> {
            final Ota.Hasil h; synchronized (ota) { h = ota.perbarui(); }
            ota.catatCek();
            final String apk = cekApk();
            runOnUiThread(() -> {
                cekJalan = false;
                if (isFinishing()) return;
                final String akt = ota.versiAktif();
                if (h.galat.isEmpty() && !akt.equals(versiHalaman) && !akt.equals(versiDialog)) {   // data lebih baru dari yang sedang tampil (sekali per versi)
                    versiDialog = akt;
                    new android.app.AlertDialog.Builder(this).setTitle("Pembaruan situs").setMessage("Data situs terbaru (" + akt + ") sudah diunduh. Muat ulang sekarang?")
                        .setPositiveButton("Muat ulang", (d, w) -> loadHome())
                        .setNegativeButton("Nanti", null).show();
                } else if (manual && h.galat.isEmpty()) android.widget.Toast.makeText(this, "Data situs sudah terbaru (" + ota.versiAktif() + ")", android.widget.Toast.LENGTH_SHORT).show();
                else if (manual) android.widget.Toast.makeText(this, "Cek pembaruan gagal: " + h.galat, android.widget.Toast.LENGTH_LONG).show();
                if (apk != null) {
                    final String[] p = apk.split("\\|", 2);
                    new android.app.AlertDialog.Builder(this).setTitle("Aplikasi versi baru").setMessage("MochiLyn App build " + p[0] + " tersedia. Unduh dan pasang sekarang?")
                        .setPositiveButton("Unduh & pasang", (d, w) -> unduhApk(p[1]))
                        .setNegativeButton("Nanti", null).show();
                }
            });
        }).start();
    }

    String versiTerpasang() {
        try { String vn = getPackageManager().getPackageInfo(getPackageName(), 0).versionName; return vn == null ? "" : vn; } catch (Throwable e) { return ""; }
    }

    private static long nomorBuild(String vn) { return vn != null && vn.matches("\\d+\\.\\d+\\.\\d+") ? Long.parseLong(vn.substring(vn.lastIndexOf('.') + 1)) : 0; }

    volatile String galatRilis = "";

    private static String ringkas(Throwable e) { String m = e.getMessage(); return e.getClass().getSimpleName() + (m == null ? "" : ": " + (m.length() > 80 ? m.substring(0, 80) : m)); }

    private static org.json.JSONObject rilisDari(int n, String url, String nama) throws org.json.JSONException {
        return new org.json.JSONObject().put("build", n).put("versi", "1.0." + n).put("url", url).put("nama", nama);
    }

    /** Rilis terbaru: {build, versi, url (apk), nama} atau null kalau gagal (alasan di galatRilis). Jalur 1: API GitHub; jalur 2 (cadangan): halaman /releases/latest (tanpa batas API). */
    org.json.JSONObject infoRilis() {
        StringBuilder err = new StringBuilder();
        try {
            HttpURLConnection c = (HttpURLConnection) new URL("https://api.github.com/repos/motionlyn/MochiLynApp/releases/latest").openConnection();
            c.setConnectTimeout(15000); c.setReadTimeout(20000);
            c.setRequestProperty("Accept", "application/vnd.github+json"); c.setRequestProperty("User-Agent", "MochiLynApp");
            int kode = c.getResponseCode();
            if (kode != 200) throw new RuntimeException("HTTP " + kode);
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) { byte[] buf = new byte[8192]; int n; while ((n = in.read(buf)) > 0) bo.write(buf, 0, n); }
            org.json.JSONObject j = new org.json.JSONObject(bo.toString("UTF-8"));
            String tag = j.optString("tag_name", "");
            if (!tag.matches("build-\\d{1,6}")) throw new RuntimeException("tag " + tag);
            int n = Integer.parseInt(tag.substring(6));
            String url = "";
            org.json.JSONArray as = j.optJSONArray("assets");
            for (int i = 0; as != null && i < as.length(); i++) { String u = as.getJSONObject(i).optString("browser_download_url", ""); if (u.endsWith(".apk")) { url = u; break; } }
            if (!url.startsWith("https://github.com/")) throw new RuntimeException("APK tidak ada di rilis");
            galatRilis = "";
            return rilisDari(n, url, j.optString("name", ""));
        } catch (Throwable e) { err.append("API: ").append(ringkas(e)); }
        try {
            HttpURLConnection c = (HttpURLConnection) new URL("https://github.com/motionlyn/MochiLynApp/releases/latest").openConnection();
            c.setInstanceFollowRedirects(false); c.setConnectTimeout(15000); c.setReadTimeout(20000); c.setRequestProperty("User-Agent", "MochiLynApp");
            int kode = c.getResponseCode();
            String loc = c.getHeaderField("Location");
            if (kode / 100 != 3 || loc == null) throw new RuntimeException("HTTP " + kode);
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("/releases/tag/(build-(\\d{1,6}))$").matcher(loc);
            if (!m.find()) throw new RuntimeException("tautan " + loc);
            int n = Integer.parseInt(m.group(2));
            galatRilis = "";
            return rilisDari(n, "https://github.com/motionlyn/MochiLynApp/releases/download/" + m.group(1) + "/MochiLyn-App-1.0." + n + ".apk", "build " + n);
        } catch (Throwable e) { err.append("  |  Web: ").append(ringkas(e)); }
        galatRilis = err.toString();
        return null;
    }

    /** "build|url apk" kalau rilis terbaru lebih baru dari yang terpasang, selain itu null. */
    private String cekApk() {
        org.json.JSONObject r = infoRilis();
        if (r == null || r.optLong("build") <= nomorBuild(versiTerpasang())) return null;
        return r.optLong("build") + "|" + r.optString("url");
    }

    /** Kabar akhir unduhan anime ke halaman. */
    void kabarDlEnd(final String key, final boolean ok, final String msg) {
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.__mochiDlEnd&&window.__mochiDlEnd(" + org.json.JSONObject.quote(key) + "," + ok + "," + org.json.JSONObject.quote(msg == null ? "" : msg) + ")", null); });
    }

    /** Unduh video ke Download/MochiLynFile/<sub>/<name>: streaming, notifikasi persentase, mencoba alamat cadangan sebelum byte pertama. */
    void dlNative(final String key, final java.util.List<String> urls, final String name, final String sub) {
        new Thread(() -> {
            final String id = bridge.openOut(name, "video/mp4", sub);
            if (id.isEmpty()) { kabarDlEnd(key, false, "tidak bisa membuat berkas"); return; }
            boolean ok = false, mulai = false; String msg = "semua alamat gagal";
            try {
                for (String u : urls) {
                    if (bridge.dlBatal.containsKey(key)) { msg = "dibatalkan"; break; }
                    HttpURLConnection c = null;
                    try {
                        c = (HttpURLConnection) new URL(u).openConnection();
                        c.setConnectTimeout(20000); c.setReadTimeout(45000); c.setInstanceFollowRedirects(true);
                        c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android) MochiLynApp");
                        int kode = c.getResponseCode();
                        String ct = String.valueOf(c.getContentType()).toLowerCase();
                        if (kode / 100 != 2 || ct.contains("html") || ct.contains("json")) { msg = "HTTP " + kode; continue; }
                        long total = c.getContentLengthLong(), done = 0, lastJs = 0;
                        bridge.setTotal(id, total);
                        Notif.Lacak lk = bridge.lacakOf(id);
                        OutputStream os = bridge.streamOf(id);
                        mulai = true;
                        try (InputStream in = c.getInputStream()) {
                            byte[] buf = new byte[131072]; int n;
                            while ((n = in.read(buf)) > 0) {
                                if (bridge.dlBatal.containsKey(key)) throw new java.io.IOException("dibatalkan");
                                os.write(buf, 0, n); done += n;
                                if (lk != null) lk.naik(done, total);
                                long now = android.os.SystemClock.uptimeMillis();
                                if (now - lastJs > 300) { lastJs = now; final long d = done, t = total;
                                    runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.__mochiDlProg&&window.__mochiDlProg(" + org.json.JSONObject.quote(key) + "," + d + "," + t + ")", null); }); }
                            }
                        }
                        if (total > 0 && done < total) throw new java.io.IOException("terpotong");
                        ok = true; break;
                    } catch (Throwable e) {
                        msg = bridge.dlBatal.containsKey(key) ? "dibatalkan" : String.valueOf(e.getMessage());
                        if (mulai) break;   // sudah menulis sebagian: jangan campur dengan alamat lain
                    } finally { if (c != null) c.disconnect(); }
                }
            } catch (Throwable e) { msg = String.valueOf(e.getMessage()); }
            String where = bridge.saveClose(bridge.token, id, ok);
            bridge.dlBatal.remove(key);
            kabarDlEnd(key, ok, ok ? where : msg);
        }).start();
    }

    private volatile boolean unduhJalan = false;
    private java.io.File apkTunda = null;   // APK sudah diunduh, menunggu izin "pasang dari sumber ini"

    /** Kirim status unduhan APK ke halaman: {s:'unduh'|'selesai'|'gagal'|'izin', p:0-100, d:byte, t:byte, m:pesan}. */
    private void kabar(final String st, final int p, final long d, final long t, final String m) {
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.__mochiUpdProg&&window.__mochiUpdProg(" +
            "{s:" + org.json.JSONObject.quote(st) + ",p:" + p + ",d:" + d + ",t:" + t + ",m:" + org.json.JSONObject.quote(m == null ? "" : m) + "})", null); });
    }

    /** Unduh APK rilis langsung di dalam aplikasi (notifikasi + progres di jendela update), lalu buka pemasang Android. */
    void unduhApk(final String url) {
        if (unduhJalan) { android.widget.Toast.makeText(this, "Unduhan pembaruan sedang berjalan", android.widget.Toast.LENGTH_SHORT).show(); return; }
        unduhJalan = true;
        final String nama = url.substring(url.lastIndexOf('/') + 1);
        android.widget.Toast.makeText(this, "Mengunduh pembaruan…", android.widget.Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            Notif.Lacak lk = new Notif.Lacak(this, "Update MochiLyn App");
            java.io.File dir = new java.io.File(getCacheDir(), "update");
            java.io.File f = new java.io.File(dir, nama);
            try {
                dir.mkdirs();
                java.io.File[] lama = dir.listFiles();
                if (lama != null) for (java.io.File x : lama) x.delete();
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(20000); c.setReadTimeout(30000); c.setInstanceFollowRedirects(true);
                if (c.getResponseCode() / 100 != 2) throw new RuntimeException("HTTP " + c.getResponseCode());
                long total = c.getContentLengthLong(), done = 0, lastJs = 0;
                kabar("unduh", 0, 0, total, "");
                try (InputStream in = c.getInputStream(); java.io.FileOutputStream os = new java.io.FileOutputStream(f)) {
                    byte[] buf = new byte[65536]; int n;
                    while ((n = in.read(buf)) > 0) {
                        os.write(buf, 0, n); done += n;
                        lk.naik(done, total);
                        long now = android.os.SystemClock.uptimeMillis();
                        if (now - lastJs > 250) { lastJs = now; kabar("unduh", total > 0 ? (int) Math.min(100, done * 100 / total) : -1, done, total, ""); }
                    }
                }
                if (total > 0 && f.length() != total) throw new RuntimeException("berkas tidak lengkap");
                java.io.FileInputStream ck = new java.io.FileInputStream(f); int b0 = ck.read(), b1 = ck.read(); ck.close();
                if (f.length() < 100000 || b0 != 'P' || b1 != 'K') throw new RuntimeException("berkas bukan APK");
                final java.io.File apk = f;
                lk.selesai("Unduhan selesai  ·  ketuk untuk memasang", pendingPasang(apk));
                kabar("selesai", 100, done, total, "");
                runOnUiThread(() -> pasang(apk));
            } catch (Throwable e) {
                f.delete();
                lk.gagal("Unduhan pembaruan gagal");
                kabar("gagal", 0, 0, 0, String.valueOf(e.getMessage()));
                final String m = String.valueOf(e.getMessage());
                runOnUiThread(() -> android.widget.Toast.makeText(this, "Unduhan pembaruan gagal: " + m, android.widget.Toast.LENGTH_LONG).show());
            } finally { unduhJalan = false; }
        }).start();
    }

    private Intent intentPasang(java.io.File f) {
        Uri u = androidx.core.content.FileProvider.getUriForFile(this, getPackageName() + ".fp", f);
        return new Intent(Intent.ACTION_VIEW).setDataAndType(u, "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    private android.app.PendingIntent pendingPasang(java.io.File f) {
        try { return android.app.PendingIntent.getActivity(this, 5151, intentPasang(f), android.app.PendingIntent.FLAG_IMMUTABLE | android.app.PendingIntent.FLAG_UPDATE_CURRENT); } catch (Throwable e) { return null; }
    }

    /** Buka pemasang Android untuk APK yang sudah diunduh. Pertama kali Android meminta izin "pasang dari sumber ini" untuk MochiLyn App. */
    void pasang(java.io.File f) {
        try {
            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                apkTunda = f;
                android.widget.Toast.makeText(this, "Aktifkan \"Izinkan dari sumber ini\" untuk MochiLyn App, lalu kembali ke aplikasi", android.widget.Toast.LENGTH_LONG).show();
                startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                kabar("izin", 100, 0, 0, "");
                return;
            }
            apkTunda = null;
            startActivity(intentPasang(f));
        } catch (Throwable e) {
            android.widget.Toast.makeText(this, "Tidak bisa membuka pemasang: " + e.getMessage(), android.widget.Toast.LENGTH_LONG).show();
        }
    }

    String infoJson() {
        try { return new org.json.JSONObject().put("versi", versiTerpasang()).put("situs", ota.versiAktif()).put("dimuat", versiHalaman).toString(); } catch (Throwable e) { return "{}"; }
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); }


    /** Sisipkan token + overlay ke index.html (sebelum skrip situs jalan). */
    private WebResourceResponse suntikHtml(WebResourceResponse res) {
        try {
            InputStream in = res.getData();
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192]; int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            in.close();
            String html = bo.toString("UTF-8");
            String tag = "<script>window.__MOCHI_TOKEN='" + bridge.token + "';</script><script src=\"/mochi/mochi-app.js\"></script><link rel=\"stylesheet\" href=\"/mochi/mochi-app.css\">";
            int i = html.indexOf("<head>");
            html = i >= 0 ? html.substring(0, i + 6) + tag + html.substring(i + 6) : tag + html;
            WebResourceResponse out = new WebResourceResponse("text/html", "utf-8", new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8)));
            out.setResponseHeaders(res.getResponseHeaders() == null ? new java.util.HashMap<String, String>() : res.getResponseHeaders());
            return out;
        } catch (Throwable e) { return res; }
    }

    /** Unduh URL http(s) ke Download/MochiLynFile (notifikasi dengan persentase). */
    void fetchToFolder(final String url, final String name, final String mime) {
        new Thread(() -> {
            boolean ok = false; String where = "";
            String id = bridge.saveOpen(bridge.token, name, mime);
            try {
                if (id.isEmpty()) throw new RuntimeException("tidak bisa membuat berkas");
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(20000); c.setReadTimeout(60000);
                String ck = CookieManager.getInstance().getCookie(url); if (ck != null) c.setRequestProperty("Cookie", ck);
                if (c.getResponseCode() / 100 != 2) throw new RuntimeException("HTTP " + c.getResponseCode());
                long total = c.getContentLengthLong(), done = 0;
                Notif.Lacak lk = bridge.lacakOf(id);
                OutputStream os = bridge.streamOf(id);
                try (InputStream in = c.getInputStream()) {
                    byte[] buf = new byte[65536]; int n;
                    while ((n = in.read(buf)) > 0) { os.write(buf, 0, n); done += n; if (lk != null) lk.naik(done, total); }
                }
                ok = true;
            } catch (Throwable e) { ok = false; }
            if (!id.isEmpty()) where = bridge.saveClose(bridge.token, id, ok);
            final boolean f = ok; final String w = where;
            runOnUiThread(() -> {
                android.widget.Toast.makeText(this, f ? "Tersimpan: " + w : "Unduhan gagal", android.widget.Toast.LENGTH_LONG).show();
            });
        }).start();
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_FILE) {
            if (fileCb != null) { fileCb.onReceiveValue(res == RESULT_OK ? WebChromeClient.FileChooserParams.parseResult(res, data) : null); fileCb = null; }
        } else super.onActivityResult(req, res, data);
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code == REQ_PERM && pendingPerm != null) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) pendingPerm.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); else pendingPerm.deny();
            pendingPerm = null;
        } else super.onRequestPermissionsResult(code, perms, results);
    }

    @Override public void onBackPressed() {
        if (kustom != null) { tutupKustom(); return; }
        if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); if (web != null) web.saveState(b); }
    @Override protected void onPause() { super.onPause(); if (web != null) web.onPause(); }
    @Override protected void onResume() {
        super.onResume();
        if (web != null) { web.onResume(); ui.postDelayed(this::cekPembaruan, 2500); }
        if (apkTunda != null && apkTunda.exists() && (Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls())) pasang(apkTunda);
    }
    @Override protected void onDestroy() { if (web != null) { web.destroy(); web = null; } super.onDestroy(); }
}
