package mochilynapp.com;

import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Pembaruan data aplikasi dari website: file situs terbaru diunduh ke penyimpanan aplikasi dan dipakai menggantikan bawaan APK.
 *  Daftar file + nomor versi dibaca dari sw.js situs (const V, const SHELL). File yang tidak ada di daftar tetap dari APK. */
public final class Ota {
    public static final String BASE = "https://www.hiurakyuu.web.id/";
    private static final long MAX_FILE = 12L * 1024 * 1024;
    private final Context ctx;
    private final SharedPreferences sp;
    private final File root;   // files/ota

    public Ota(Context c) {
        ctx = c.getApplicationContext();
        sp = ctx.getSharedPreferences("ota", Context.MODE_PRIVATE);
        root = new File(ctx.getFilesDir(), "ota");
    }

    /** Versi situs yang sedang dipakai (hasil OTA kalau ada, kalau tidak yang dibundel di APK). */
    public String versiAktif() {
        String v = sp.getString("v", "");
        if (!v.isEmpty() && new File(root, "index.html").exists()) return v;
        try (InputStream in = ctx.getAssets().open("mochi/site-version.txt")) {
            byte[] b = new byte[64]; int n = in.read(b); return new String(b, 0, Math.max(n, 0)).trim();
        } catch (Throwable e) { return ""; }
    }

    /** Berkas hasil OTA untuk path situs (mis. "app.js"), atau null kalau harus dari APK. */
    public WebResourceResponse buka(String path) {
        try {
            if (path == null || path.isEmpty() || path.contains("..")) return null;
            if (path.startsWith("/")) path = path.substring(1);
            if (path.isEmpty()) path = "index.html";
            File f = new File(root, path);
            if (!f.isFile() || !f.getCanonicalPath().startsWith(root.getCanonicalPath() + File.separator)) return null;
            return new WebResourceResponse(mime(path), mime(path).startsWith("text/") || mime(path).contains("javascript") || mime(path).contains("json") ? "utf-8" : null, new FileInputStream(f));
        } catch (Throwable e) { return null; }
    }

    private static String mime(String p) {
        String l = p.toLowerCase();
        if (l.endsWith(".html")) return "text/html";
        if (l.endsWith(".js")) return "application/javascript";
        if (l.endsWith(".css")) return "text/css";
        if (l.endsWith(".json") || l.endsWith(".webmanifest")) return "application/json";
        if (l.endsWith(".svg")) return "image/svg+xml";
        int i = l.lastIndexOf('.');
        String m = i >= 0 ? MimeTypeMap.getSingleton().getMimeTypeFromExtension(l.substring(i + 1)) : null;
        return m == null ? "application/octet-stream" : m;
    }

    private static byte[] ambil(String url, long maks) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000); c.setReadTimeout(30000); c.setInstanceFollowRedirects(true);
        c.setRequestProperty("Cache-Control", "no-cache");
        if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode() + " " + url);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream(); byte[] b = new byte[32768]; int n; long t = 0;
            while ((n = in.read(b)) > 0) { t += n; if (t > maks) throw new Exception("terlalu besar"); bo.write(b, 0, n); }
            return bo.toByteArray();
        }
    }

    public static class Hasil { public boolean baru; public String versi = ""; public int jumlah; public String galat = ""; }

    /** Cek + unduh. Dipanggil dari thread latar. baru = true kalau ada versi baru yang sudah terpasang (perlu muat ulang). */
    public Hasil perbarui() {
        Hasil h = new Hasil();
        File tmp = new File(ctx.getFilesDir(), "ota_tmp");
        try {
            String sw = new String(ambil(BASE + "sw.js?t=" + System.currentTimeMillis(), 600000), "UTF-8");
            Matcher mv = Pattern.compile("const\\s+V\\s*=\\s*'([\\w.\\-]+)'").matcher(sw);
            Matcher ms = Pattern.compile("const\\s+SHELL\\s*=\\s*\\[(.*?)\\]", Pattern.DOTALL).matcher(sw);
            if (!mv.find() || !ms.find()) { h.galat = "sw.js situs tidak dikenali"; return h; }
            h.versi = mv.group(1);
            if (h.versi.equals(versiAktif())) return h;
            List<String> files = new ArrayList<>();
            Matcher mf = Pattern.compile("'([^']+)'").matcher(ms.group(1));
            while (mf.find()) {
                String f = mf.group(1);
                if (f.equals("./")) f = "index.html";
                if (!f.matches("[A-Za-z0-9_\\-./]{1,120}") || f.contains("..") || f.startsWith("/") || f.equals("sw.js") || files.contains(f)) continue;
                files.add(f);
            }
            if (!files.contains("index.html") || !files.contains("app.js") || !files.contains("config.js")) { h.galat = "daftar file situs tidak lengkap"; return h; }
            deleteTree(tmp); tmp.mkdirs();
            for (String f : files) {
                byte[] d = ambil(BASE + f, MAX_FILE);
                File out = new File(tmp, f); out.getParentFile().mkdirs();
                try (OutputStream os = new FileOutputStream(out)) { os.write(d); }
            }
            File lama = new File(ctx.getFilesDir(), "ota_old");
            deleteTree(lama);
            if (root.exists() && !root.renameTo(lama)) deleteTree(root);
            if (!tmp.renameTo(root)) throw new Exception("gagal memasang berkas");
            deleteTree(lama);
            sp.edit().putString("v", h.versi).putLong("t", System.currentTimeMillis()).apply();
            h.baru = true; h.jumlah = files.size();
        } catch (Throwable e) {
            h.galat = String.valueOf(e.getMessage());
            deleteTree(tmp);
        }
        return h;
    }

    public long terakhirCek() { return sp.getLong("cek", 0); }
    public void catatCek() { sp.edit().putLong("cek", System.currentTimeMillis()).apply(); }

    private static void deleteTree(File f) {
        if (f == null || !f.exists()) return;
        File[] k = f.listFiles();
        if (k != null) for (File x : k) deleteTree(x);
        f.delete();
    }
}
