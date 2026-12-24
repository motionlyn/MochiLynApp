package mochilynapp.com;

import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceResponse;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Pembaruan data aplikasi dari website. Sumbernya sama dengan yang dipakai situs langsung (sw.js): tabel Supabase site_state (versi aktif) →
 *  site_versions.manifest ({path: {h: hash, t: tipe}}) → file di Storage publik "site/blobs/<hash>". File hasil unduhan dipakai menggantikan bawaan APK;
 *  file yang tidak ada di manifest tetap dari APK. sw.js dan updater.js tidak ikut (dilindungi, sama seperti di situs). */
public final class Ota {
    private static final long MAX_FILE = 16L * 1024 * 1024;
    private static final Pattern P_URL = Pattern.compile("SUPABASE_URL\\s*:\\s*'([^']+)'");
    private static final Pattern P_KEY = Pattern.compile("SUPABASE_ANON_KEY\\s*:\\s*'([^']+)'");
    private final Context ctx;
    private final SharedPreferences sp;
    private final File root;   // files/ota2

    public Ota(Context c) {
        ctx = c.getApplicationContext();
        sp = ctx.getSharedPreferences("ota2", Context.MODE_PRIVATE);
        root = new File(ctx.getFilesDir(), "ota2");
        // buang sisa versi lama (yang salah mengambil dari hosting)
        deleteTree(new File(ctx.getFilesDir(), "ota")); deleteTree(new File(ctx.getFilesDir(), "ota_tmp")); deleteTree(new File(ctx.getFilesDir(), "ota_old"));
        try { ctx.getSharedPreferences("ota", Context.MODE_PRIVATE).edit().clear().apply(); } catch (Throwable e) { /* abaikan */ }
    }

    private long idTersimpan() { return new File(root, "_manifest.json").isFile() ? sp.getLong("id", 0) : 0; }

    /** Teks versi yang dipakai sekarang. */
    public String versiAktif() {
        long id = idTersimpan();
        return id > 0 ? "situs #" + id : "bawaan APK";
    }

    /** Berkas hasil pembaruan untuk path situs (mis. "app.js"), atau null kalau harus dari APK. */
    public WebResourceResponse buka(String path) {
        try {
            if (path == null || path.contains("..")) return null;
            if (path.startsWith("/")) path = path.substring(1);
            if (path.isEmpty()) path = "index.html";
            if (path.startsWith("_")) return null;
            File f = new File(root, path);
            if (!f.isFile() || !f.getCanonicalPath().startsWith(root.getCanonicalPath() + File.separator)) return null;
            String m = mime(path);
            return new WebResourceResponse(m, m.startsWith("text/") || m.contains("javascript") || m.contains("json") ? "utf-8" : null, new FileInputStream(f));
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

    private static byte[] ambil(String url, String key, long maks) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000); c.setReadTimeout(40000); c.setInstanceFollowRedirects(true);
        c.setRequestProperty("Cache-Control", "no-cache");
        if (key != null) { c.setRequestProperty("apikey", key); c.setRequestProperty("Authorization", "Bearer " + key); }
        if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream(); byte[] b = new byte[32768]; int n; long t = 0;
            while ((n = in.read(b)) > 0) { t += n; if (t > maks) throw new Exception("berkas terlalu besar"); bo.write(b, 0, n); }
            return bo.toByteArray();
        }
    }

    private static String baca(File f) throws Exception {
        try (InputStream in = new FileInputStream(f)) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n;
            while ((n = in.read(b)) > 0) bo.write(b, 0, n);
            return bo.toString("UTF-8");
        }
    }

    private String asset(String nama) throws Exception {
        try (InputStream in = ctx.getAssets().open(nama)) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n;
            while ((n = in.read(b)) > 0) bo.write(b, 0, n);
            return bo.toString("UTF-8");
        }
    }

    public static class Hasil { public boolean baru; public String versi = ""; public int jumlah; public String galat = ""; }

    /** Cek + unduh (thread latar). baru = true kalau versi baru sudah terpasang dan halaman perlu dimuat ulang. */
    public Hasil perbarui() {
        final Hasil h = new Hasil();
        File tmp = new File(ctx.getFilesDir(), "ota2_tmp");
        try {
            String cf = asset("config.js");
            Matcher mu = P_URL.matcher(cf), mk = P_KEY.matcher(cf);
            if (!mu.find() || !mk.find()) { h.galat = "config.js tidak terbaca"; return h; }
            final String sb = mu.group(1).replaceAll("/+$", ""), key = mk.group(1);
            JSONArray st = new JSONArray(new String(ambil(sb + "/rest/v1/site_state?id=eq.1&select=active_version", key, 100000), "UTF-8"));
            if (st.length() == 0 || st.getJSONObject(0).isNull("active_version")) {
                if (idTersimpan() > 0) { deleteTree(root); sp.edit().putLong("id", 0).apply(); h.baru = true; h.versi = "bawaan"; }
                return h;      // belum ada versi unggahan: situs = bawaan hosting/APK
            }
            final long id = st.getJSONObject(0).getLong("active_version");
            h.versi = "situs #" + id;
            if (id == idTersimpan()) return h;
            JSONArray vs = new JSONArray(new String(ambil(sb + "/rest/v1/site_versions?id=eq." + id + "&select=manifest", key, 4000000), "UTF-8"));
            if (vs.length() == 0) { h.galat = "manifest versi tidak ada"; return h; }
            final JSONObject man = vs.getJSONObject(0).getJSONObject("manifest");
            JSONObject lama = new JSONObject();
            try { File mf = new File(root, "_manifest.json"); if (mf.isFile()) lama = new JSONObject(baca(mf)); } catch (Throwable e) { /* tanpa cache */ }

            final List<String> paths = new ArrayList<>();
            for (Iterator<String> it = man.keys(); it.hasNext();) {
                String p = it.next(); JSONObject e = man.optJSONObject(p);
                if (e == null || p.equals("__meta__") || p.equals("sw.js") || p.equals("updater.js")) continue;
                String hs = e.optString("h", "");
                if (!p.matches("[A-Za-z0-9_\\-./]{1,160}") || p.contains("..") || p.startsWith("/") || p.startsWith("_") || !hs.matches("[A-Za-z0-9_\\-]{6,128}")) continue;
                paths.add(p);
            }
            if (paths.isEmpty()) { h.galat = "manifest kosong"; return h; }
            if (paths.size() > 800) { h.galat = "manifest terlalu besar"; return h; }
            deleteTree(tmp); tmp.mkdirs();
            ExecutorService ex = Executors.newFixedThreadPool(5);
            List<Future<Boolean>> fs = new ArrayList<>();
            final JSONObject lamaF = lama; final File tmpF = tmp;
            for (final String p : paths) fs.add(ex.submit(() -> {
                String hs = man.getJSONObject(p).getString("h");
                File out = new File(tmpF, p); out.getParentFile().mkdirs();
                JSONObject lo = lamaF.optJSONObject(p); File src = new File(root, p);
                if (lo != null && hs.equals(lo.optString("h")) && src.isFile()) {   // isi sama dengan versi terpasang: salin saja
                    try (InputStream in = new FileInputStream(src); OutputStream os = new FileOutputStream(out)) { byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) os.write(b, 0, n); }
                    return true;
                }
                byte[] d = ambil(sb + "/storage/v1/object/public/site/blobs/" + hs, null, MAX_FILE);
                try (OutputStream os = new FileOutputStream(out)) { os.write(d); }
                return true;
            }));
            try { for (Future<Boolean> f : fs) f.get(); } finally { ex.shutdownNow(); }
            try (OutputStream os = new FileOutputStream(new File(tmp, "_manifest.json"))) { os.write(man.toString().getBytes("UTF-8")); }
            File old = new File(ctx.getFilesDir(), "ota2_old");
            deleteTree(old);
            if (root.exists() && !root.renameTo(old)) deleteTree(root);
            if (!tmp.renameTo(root)) throw new Exception("gagal memasang berkas");
            deleteTree(old);
            sp.edit().putLong("id", id).apply();
            h.baru = true; h.jumlah = paths.size();
        } catch (Throwable e) {
            Throwable c = e.getCause() != null ? e.getCause() : e;
            h.galat = String.valueOf(c.getMessage());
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
