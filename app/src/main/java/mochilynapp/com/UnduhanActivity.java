package mochilynapp.com;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Pustaka Unduhan: daftar per anime dengan thumbnail, bisa portrait maupun landscape. */
public class UnduhanActivity extends Activity {
    private int BG, KARTU, AKSEN, TEKS, REDUP;
    private String sub = "AnimeLynn";
    private LinearLayout isi;
    private TextView ringkas;
    private final ExecutorService pool = Executors.newFixedThreadPool(2);
    private SharedPreferences pref;

    private int dp(float v) { return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()); }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        String s = getIntent().getStringExtra("sub"); if (AppBridge.okSub(s)) sub = s;
        pref = getSharedPreferences("thumb", MODE_PRIVATE);
        Tema tm = Tema.muat(this);
        BG = tm.bg; KARTU = tm.kartu; AKSEN = tm.aksen; TEKS = tm.teks; REDUP = Tema.alfa(tm.teks, 0xB3);
        getWindow().setStatusBarColor(BG); getWindow().setNavigationBarColor(BG);
        if (Tema.terang(BG) && android.os.Build.VERSION.SDK_INT >= 23) {
            int f = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | (android.os.Build.VERSION.SDK_INT >= 26 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
            getWindow().getDecorView().setSystemUiVisibility(f);
        }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BG);
        root.setFitsSystemWindows(true);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL); bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(6), dp(6), dp(16), dp(6));
        Ikon kembali = new Ikon(this, Ikon.BACK);
        kembali.setOnClickListener(v -> finish());
        kembali.setPadding(dp(10), dp(10), dp(10), dp(10));
        bar.addView(kembali, new LinearLayout.LayoutParams(dp(48), dp(48)));
        LinearLayout jd = new LinearLayout(this); jd.setOrientation(LinearLayout.VERTICAL);
        TextView t = tv("Unduhan", 20, TEKS, true);
        ringkas = tv("", 12, REDUP, false);
        jd.addView(t); jd.addView(ringkas);
        bar.addView(jd, new LinearLayout.LayoutParams(0, -2, 1f));
        root.addView(bar, new LinearLayout.LayoutParams(-1, -2));

        ScrollView sv = new ScrollView(this);
        sv.setFillViewport(true);
        isi = new LinearLayout(this); isi.setOrientation(LinearLayout.VERTICAL);
        isi.setPadding(dp(12), dp(4), dp(12), dp(24));
        sv.addView(isi, new ViewGroup.LayoutParams(-1, -2));
        root.addView(sv, new LinearLayout.LayoutParams(-1, 0, 1f));
        setContentView(root);
    }

    @Override protected void onResume() { super.onResume(); muat(); }
    @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); muat(); }
    @Override protected void onDestroy() { pool.shutdownNow(); super.onDestroy(); }

    private TextView tv(String s, float sp, int warna, boolean tebal) {
        TextView v = new TextView(this);
        v.setText(s); v.setTextSize(sp); v.setTextColor(warna);
        if (tebal) v.setTypeface(Typeface.DEFAULT_BOLD);
        return v;
    }

    private GradientDrawable bulat(int warna, float r) { GradientDrawable g = new GradientDrawable(); g.setColor(warna); g.setCornerRadius(dp(r)); return g; }

    private void muat() {
        isi.removeAllViews();
        List<String[]> l = AppBridge.daftar(this, sub);
        long total = 0; for (String[] x : l) { try { total += Long.parseLong(x[2]); } catch (Exception e) { /* abaikan */ } }
        ringkas.setText(l.isEmpty() ? "Belum ada file" : l.size() + " file · " + UnduhanUtil.ukuran(total));
        if (l.isEmpty()) {
            TextView k = tv("Belum ada unduhan.\nBuka episode anime, tekan Download, lalu filenya muncul di sini dan bisa ditonton tanpa internet.", 14, REDUP, false);
            k.setGravity(Gravity.CENTER); k.setPadding(dp(28), dp(80), dp(28), 0);
            isi.addView(k, new LinearLayout.LayoutParams(-1, -2));
            return;
        }
        Map<String, List<String[]>> grup = new LinkedHashMap<>();
        for (String[] x : l) {
            String a = UnduhanUtil.info(x[1])[0];
            List<String[]> g = grup.get(a.toLowerCase());
            if (g == null) { g = new ArrayList<>(); grup.put(a.toLowerCase(), g); }
            g.add(x);
        }
        int lebar = getResources().getDisplayMetrics().widthPixels - dp(24);
        int kol = Math.max(2, Math.min(5, (int) (lebar / (float) dp(170))));
        for (List<String[]> g : grup.values()) {
            Collections.sort(g, (p, q) -> UnduhanUtil.ALAMI.compare(p[1], q[1]));
            long u = 0; for (String[] x : g) { try { u += Long.parseLong(x[2]); } catch (Exception e) { /* abaikan */ } }
            LinearLayout kepala = new LinearLayout(this); kepala.setOrientation(LinearLayout.VERTICAL);
            kepala.setPadding(dp(4), dp(18), dp(4), dp(8));
            kepala.addView(tv(UnduhanUtil.info(g.get(0)[1])[0], 16, TEKS, true));
            kepala.addView(tv(g.size() + " episode · " + UnduhanUtil.ukuran(u), 12, REDUP, false));
            isi.addView(kepala, new LinearLayout.LayoutParams(-1, -2));
            for (int i = 0; i < g.size(); i += kol) {
                LinearLayout baris = new LinearLayout(this); baris.setOrientation(LinearLayout.HORIZONTAL);
                for (int k = 0; k < kol; k++) {
                    LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, -2, 1f);
                    lp.setMargins(dp(4), dp(4), dp(4), dp(8));
                    if (i + k < g.size()) baris.addView(kartu(g.get(i + k)), lp);
                    else baris.addView(new View(this), lp);
                }
                isi.addView(baris, new LinearLayout.LayoutParams(-1, -2));
            }
        }
    }

    private View kartu(final String[] x) {
        String[] inf = UnduhanUtil.info(x[1]);
        long ukuran = 0, t = 0; try { ukuran = Long.parseLong(x[2]); t = Long.parseLong(x[3]); } catch (Exception e) { /* abaikan */ }
        LinearLayout k = new LinearLayout(this); k.setOrientation(LinearLayout.VERTICAL);
        k.setBackground(bulat(KARTU, 12));
        k.setClipToOutline(true);

        FrameLayout th = new FrameLayout(this);
        th.setBackgroundColor(0xFF000000);
        final ImageView gb = new ImageView(this); gb.setScaleType(ImageView.ScaleType.CENTER_CROP);
        th.addView(gb, new FrameLayout.LayoutParams(-1, -1));
        Ikon main = new Ikon(this, Ikon.PLAY); main.warna(0xCCFFFFFF); main.setClickable(false);
        FrameLayout.LayoutParams mp = new FrameLayout.LayoutParams(dp(38), dp(38), Gravity.CENTER);
        GradientDrawable lingkar = bulat(0x66000000, 20); lingkar.setShape(GradientDrawable.OVAL); main.setBackground(lingkar);
        th.addView(main, mp);
        final TextView dur = tv("", 11, 0xFFFFFFFF, true);
        dur.setBackground(bulat(0xB3000000, 6)); dur.setPadding(dp(6), dp(2), dp(6), dp(2));
        FrameLayout.LayoutParams dl = new FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM | Gravity.END); dl.setMargins(0, 0, dp(6), dp(6));
        th.addView(dur, dl);
        if (!inf[2].isEmpty()) {
            TextView q = tv(inf[2], 10, Tema.di(AKSEN), true);
            q.setBackground(bulat(AKSEN, 6)); q.setPadding(dp(6), dp(2), dp(6), dp(2));
            FrameLayout.LayoutParams ql = new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.START); ql.setMargins(dp(6), dp(6), 0, 0);
            th.addView(q, ql);
        }
        k.addView(th, new LinearLayout.LayoutParams(-1, 0));   // tinggi diatur 16:9 di bawah
        th.post(() -> { ViewGroup.LayoutParams lp = th.getLayoutParams(); lp.height = th.getWidth() * 9 / 16; th.setLayoutParams(lp); });

        LinearLayout bw = new LinearLayout(this); bw.setOrientation(LinearLayout.HORIZONTAL); bw.setGravity(Gravity.CENTER_VERTICAL);
        bw.setPadding(dp(10), dp(8), dp(2), dp(8));
        LinearLayout tx = new LinearLayout(this); tx.setOrientation(LinearLayout.VERTICAL);
        TextView jd = tv(inf[1].isEmpty() ? inf[0] : inf[1], 14, TEKS, true); jd.setSingleLine(true); jd.setEllipsize(android.text.TextUtils.TruncateAt.END);
        TextView sb = tv(UnduhanUtil.ukuran(ukuran) + (t > 0 ? " · " + UnduhanUtil.lalu(t) : ""), 11, REDUP, false); sb.setSingleLine(true); sb.setEllipsize(android.text.TextUtils.TruncateAt.END);
        tx.addView(jd); tx.addView(sb);
        bw.addView(tx, new LinearLayout.LayoutParams(0, -2, 1f));
        Ikon sampah = new Ikon(this, Ikon.TRASH); sampah.warna(REDUP);
        sampah.setPadding(dp(8), dp(8), dp(8), dp(8));
        sampah.setOnClickListener(v -> new AlertDialog.Builder(this).setTitle("Hapus unduhan?").setMessage(x[1])
            .setPositiveButton("Hapus", (d, w) -> { AppBridge.hapusBerkas(this, x[0], sub); muat(); })
            .setNegativeButton("Batal", null).show());
        bw.addView(sampah, new LinearLayout.LayoutParams(dp(38), dp(38)));
        k.addView(bw, new LinearLayout.LayoutParams(-1, -2));

        k.setOnClickListener(v -> startActivity(new Intent(this, PlayerActivity.class).putExtra("id", x[0]).putExtra("sub", sub)));
        thumb(x, ukuran, gb, dur);
        return k;
    }

    private void thumb(final String[] x, final long ukuran, final ImageView gb, final TextView dur) {
        final String key = Integer.toHexString((x[0] + "|" + ukuran).hashCode());
        gb.setTag(key);
        final File f = new File(new File(getCacheDir(), "thumb"), key + ".jpg");
        final long d0 = pref.getLong("dur_" + key, -1);
        if (d0 >= 0) dur.setText(UnduhanUtil.waktu(d0)); else dur.setVisibility(View.GONE);
        pool.execute(() -> {
            Bitmap bm = null; long dur2 = d0;
            try {
                if (f.exists()) bm = android.graphics.BitmapFactory.decodeFile(f.getAbsolutePath());
                if (bm == null || d0 < 0) {
                    Uri u = AppBridge.uriDari(x[0], sub); if (u == null) return;
                    MediaMetadataRetriever r = new MediaMetadataRetriever();
                    try {
                        r.setDataSource(this, u);
                        String ds = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                        if (ds != null) dur2 = Long.parseLong(ds);
                        if (bm == null) {
                            Bitmap fr = r.getFrameAtTime(Math.min(dur2 > 0 ? dur2 * 1000 / 8 : 3000000L, 60000000L), MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
                            if (fr != null) {
                                int w = 480, h = Math.max(1, fr.getHeight() * w / Math.max(1, fr.getWidth()));
                                bm = Bitmap.createScaledBitmap(fr, w, h, true);
                                f.getParentFile().mkdirs();
                                try (FileOutputStream o = new FileOutputStream(f)) { bm.compress(Bitmap.CompressFormat.JPEG, 80, o); }
                            }
                        }
                    } finally { try { r.release(); } catch (Throwable e) { /* abaikan */ } }
                    if (dur2 >= 0) pref.edit().putLong("dur_" + key, dur2).apply();
                }
            } catch (Throwable e) { /* tanpa thumbnail */ }
            final Bitmap hasil = bm; final long dd = dur2;
            runOnUiThread(() -> {
                if (!key.equals(gb.getTag())) return;
                if (hasil != null) gb.setImageBitmap(hasil);
                if (dd >= 0) { dur.setText(UnduhanUtil.waktu(dd)); dur.setVisibility(View.VISIBLE); }
            });
        });
    }
}
