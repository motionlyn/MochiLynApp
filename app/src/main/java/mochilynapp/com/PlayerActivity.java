package mochilynapp.com;

import android.app.Activity;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;
import android.widget.Toast;
import android.widget.VideoView;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Pemutar unduhan: tampilan sendiri (bukan pemutar web), bisa portrait / landscape.
 * Ketuk = tampil/sembunyi kontrol, ketuk dua kali kiri/kanan = mundur/maju 10 dtk,
 * geser vertikal kiri = kecerahan, kanan = volume, geser horizontal = cari posisi.
 */
public class PlayerActivity extends Activity {
    private int AKSEN = 0xFFFF5FA2;
    private final Handler h = new Handler(Looper.getMainLooper());
    private FrameLayout root, ui;
    private VideoView vv;
    private MediaPlayer mp;
    private LinearLayout atas, tengah, bawah;
    private Ikon bPlay, bPrev, bNext, bRot, bPip;
    private TextView judul, subjudul, tCur, tDur, bKec, hud, flashL, flashR;
    private SeekBar sb;
    private boolean uiTampil = true, seretSb = false, siap = false, mulaiLagi = true;
    private float kecepatan = 1f;
    private int vw = 16, vh = 9;
    private String sub;
    private final List<String[]> daftar = new ArrayList<>();
    private int idx = 0;
    private SharedPreferences pref;
    private AudioManager am;
    private long simpanT = 0;
    private int kunci = 0; // 0 otomatis, 1 landscape, 2 portrait

    private int dp(float v) { return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()); }

    private final Runnable tik = new Runnable() { @Override public void run() { perbarui(); h.postDelayed(this, 400); } };
    private final Runnable sembunyi = () -> tampil(false);
    private final Runnable hilangHud = () -> { hud.setVisibility(View.GONE); };

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        pref = getSharedPreferences("player", MODE_PRIVATE);
        AKSEN = Tema.muat(this).aksen;
        am = (AudioManager) getSystemService(AUDIO_SERVICE);
        sub = getIntent().getStringExtra("sub"); if (!AppBridge.okSub(sub)) sub = "AnimeLynn";
        String id = getIntent().getStringExtra("id");
        if (id == null) { finish(); return; }
        // daftar putar = episode anime yang sama, urut episode
        String namaIni = null;
        for (String[] x : AppBridge.daftar(this, sub)) if (x[0].equals(id)) namaIni = x[1];
        if (namaIni == null) { finish(); return; }
        String animeIni = UnduhanUtil.info(namaIni)[0];
        for (String[] x : AppBridge.daftar(this, sub)) if (UnduhanUtil.info(x[1])[0].equalsIgnoreCase(animeIni)) daftar.add(x);
        Collections.sort(daftar, (p, q) -> UnduhanUtil.ALAMI.compare(p[1], q[1]));
        for (int i = 0; i < daftar.size(); i++) if (daftar.get(i)[0].equals(id)) idx = i;

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        getWindow().setStatusBarColor(Color.TRANSPARENT); getWindow().setNavigationBarColor(Color.TRANSPARENT);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);
        bangun();
        immersive();
        buka(idx, true);
    }

    // ---------- tampilan ----------
    private TextView tv(String s, float sp, boolean tebal) {
        TextView v = new TextView(this); v.setText(s); v.setTextSize(sp); v.setTextColor(Color.WHITE);
        if (tebal) v.setTypeface(Typeface.DEFAULT_BOLD);
        v.setShadowLayer(4, 0, 0, 0xFF000000);
        return v;
    }

    private GradientDrawable bulat(int warna, float r) { GradientDrawable g = new GradientDrawable(); g.setColor(warna); g.setCornerRadius(dp(r)); return g; }

    private Ikon ik(int tipe, int ukuranDp, View.OnClickListener l) {
        Ikon i = new Ikon(this, tipe); i.setOnClickListener(l);
        int p = dp(ukuranDp / 5f + 2); i.setPadding(p, p, p, p);
        return i;
    }

    private void bangun() {
        root = new FrameLayout(this); root.setBackgroundColor(Color.BLACK);
        vv = new VideoView(this);
        root.addView(vv, new FrameLayout.LayoutParams(-1, -1, Gravity.CENTER));

        // lapisan gestur (di bawah kontrol)
        View gest = new View(this);
        final GestureDetector gd = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            float mulaiTerang; int mulaiVol; long mulaiPos; int mode; // 0 belum, 1 seek, 2 terang, 3 volume
            long targetPos;
            @Override public boolean onDown(MotionEvent e) { mode = 0; return true; }
            @Override public boolean onSingleTapConfirmed(MotionEvent e) { tampil(!uiTampil); return true; }
            @Override public boolean onDoubleTap(MotionEvent e) {
                boolean kanan = e.getX() > root.getWidth() / 2f;
                lompat(kanan ? 10000 : -10000);
                TextView f = kanan ? flashR : flashL;
                f.setVisibility(View.VISIBLE); f.removeCallbacks(null);
                f.postDelayed(() -> f.setVisibility(View.GONE), 600);
                return true;
            }
            @Override public boolean onScroll(MotionEvent a, MotionEvent c, float dx, float dy) {
                if (a == null || !siap) return false;
                float tx = c.getX() - a.getX(), ty = c.getY() - a.getY();
                if (mode == 0) {
                    if (Math.abs(tx) < dp(12) && Math.abs(ty) < dp(12)) return true;
                    if (Math.abs(tx) > Math.abs(ty)) { mode = 1; mulaiPos = vv.getCurrentPosition(); }
                    else if (a.getX() < root.getWidth() / 2f) { mode = 2; WindowManager.LayoutParams lp = getWindow().getAttributes(); mulaiTerang = lp.screenBrightness < 0 ? 0.5f : lp.screenBrightness; }
                    else { mode = 3; mulaiVol = am.getStreamVolume(AudioManager.STREAM_MUSIC); }
                }
                if (mode == 1) {
                    long dur = vv.getDuration();
                    targetPos = Math.max(0, Math.min(dur, mulaiPos + (long) (tx / root.getWidth() * Math.min(dur, 120000))));
                    kabar((tx >= 0 ? "▶▶  " : "◀◀  ") + UnduhanUtil.waktu(targetPos) + " / " + UnduhanUtil.waktu(dur));
                } else if (mode == 2) {
                    float v = Math.max(0.02f, Math.min(1f, mulaiTerang - ty / root.getHeight() * 1.2f));
                    WindowManager.LayoutParams lp = getWindow().getAttributes(); lp.screenBrightness = v; getWindow().setAttributes(lp);
                    kabar("Kecerahan  " + Math.round(v * 100) + "%");
                } else if (mode == 3) {
                    int mx = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
                    int v = Math.max(0, Math.min(mx, Math.round(mulaiVol - ty / root.getHeight() * 1.4f * mx)));
                    am.setStreamVolume(AudioManager.STREAM_MUSIC, v, 0);
                    kabar("Volume  " + Math.round(v * 100f / mx) + "%");
                }
                return true;
            }
            { /* penanda akhir geser lewat onTouch di bawah */ }
            long ambilTarget() { long t = targetPos; targetPos = -1; return mode == 1 ? t : -1; }
        });
        final long[] seekAkhir = {-1};
        gest.setOnTouchListener((v, e) -> {
            boolean r = gd.onTouchEvent(e);
            if (e.getActionMasked() == MotionEvent.ACTION_UP || e.getActionMasked() == MotionEvent.ACTION_CANCEL) {
                if (hud.getVisibility() == View.VISIBLE && hud.getText().toString().contains("/")) {
                    String[] p = hud.getText().toString().replaceAll("[^0-9:/ ]", "").trim().split("\\s*/\\s*");
                    long t = parse(p[0]); if (t >= 0 && siap) vv.seekTo((int) t);
                    hud.setText("");
                }
                h.removeCallbacks(hilangHud); h.postDelayed(hilangHud, 500);
            }
            return r;
        });
        root.addView(gest, new FrameLayout.LayoutParams(-1, -1));

        flashL = tv("◀◀  10 dtk", 15, true); flashR = tv("10 dtk  ▶▶", 15, true);
        for (TextView f : new TextView[]{flashL, flashR}) { f.setBackground(bulat(0x80000000, 22)); f.setPadding(dp(16), dp(10), dp(16), dp(10)); f.setVisibility(View.GONE); }
        root.addView(flashL, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_VERTICAL | Gravity.START));
        root.addView(flashR, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_VERTICAL | Gravity.END));
        ((FrameLayout.LayoutParams) flashL.getLayoutParams()).leftMargin = dp(48); ((FrameLayout.LayoutParams) flashR.getLayoutParams()).rightMargin = dp(48);

        hud = tv("", 18, true); hud.setBackground(bulat(0xB3000000, 14)); hud.setPadding(dp(18), dp(10), dp(18), dp(10)); hud.setVisibility(View.GONE);
        root.addView(hud, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER));

        // kontrol
        ui = new FrameLayout(this);
        GradientDrawable gAtas = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{0xCC000000, 0x00000000});
        GradientDrawable gBawah = new GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP, new int[]{0xDD000000, 0x00000000});

        atas = new LinearLayout(this); atas.setOrientation(LinearLayout.HORIZONTAL); atas.setGravity(Gravity.CENTER_VERTICAL); atas.setBackground(gAtas);
        atas.addView(ik(Ikon.BACK, 44, v -> finish()), new LinearLayout.LayoutParams(dp(44), dp(44)));
        LinearLayout jd = new LinearLayout(this); jd.setOrientation(LinearLayout.VERTICAL); jd.setPadding(dp(6), 0, dp(6), 0);
        judul = tv("", 16, true); judul.setSingleLine(true); judul.setEllipsize(android.text.TextUtils.TruncateAt.END);
        subjudul = tv("", 12, false); subjudul.setAlpha(0.75f); subjudul.setSingleLine(true); subjudul.setEllipsize(android.text.TextUtils.TruncateAt.END);
        jd.addView(judul); jd.addView(subjudul);
        atas.addView(jd, new LinearLayout.LayoutParams(0, -2, 1f));
        bPip = ik(Ikon.PIP, 44, v -> masukPip());
        if (Build.VERSION.SDK_INT >= 26) atas.addView(bPip, new LinearLayout.LayoutParams(dp(44), dp(44)));
        ui.addView(atas, new FrameLayout.LayoutParams(-1, -2, Gravity.TOP));

        tengah = new LinearLayout(this); tengah.setOrientation(LinearLayout.HORIZONTAL); tengah.setGravity(Gravity.CENTER);
        bPrev = ik(Ikon.PREV, 52, v -> buka(idx - 1, false));
        Ikon rew = ik(Ikon.REW, 56, v -> lompat(-10000));
        bPlay = ik(Ikon.PLAY, 72, v -> toggle());
        bPlay.setBackground(bulat(AKSEN, 40)); bPlay.warna(Tema.di(AKSEN));
        Ikon fwd = ik(Ikon.FWD, 56, v -> lompat(10000));
        bNext = ik(Ikon.NEXT, 52, v -> buka(idx + 1, false));
        tengah.addView(bPrev, new LinearLayout.LayoutParams(dp(52), dp(52)));
        LinearLayout.LayoutParams m = new LinearLayout.LayoutParams(dp(56), dp(56)); m.setMargins(dp(10), 0, dp(10), 0);
        tengah.addView(rew, m);
        LinearLayout.LayoutParams mb = new LinearLayout.LayoutParams(dp(72), dp(72)); mb.setMargins(dp(8), 0, dp(8), 0);
        tengah.addView(bPlay, mb);
        LinearLayout.LayoutParams m2 = new LinearLayout.LayoutParams(dp(56), dp(56)); m2.setMargins(dp(10), 0, dp(10), 0);
        tengah.addView(fwd, m2);
        tengah.addView(bNext, new LinearLayout.LayoutParams(dp(52), dp(52)));
        ui.addView(tengah, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER));

        bawah = new LinearLayout(this); bawah.setOrientation(LinearLayout.VERTICAL); bawah.setBackground(gBawah);
        LinearLayout r1 = new LinearLayout(this); r1.setOrientation(LinearLayout.HORIZONTAL); r1.setGravity(Gravity.CENTER_VERTICAL);
        tCur = tv("00:00", 12, false); tDur = tv("00:00", 12, false);
        sb = new SeekBar(this); sb.setMax(1000);
        sb.setProgressTintList(ColorStateList.valueOf(AKSEN)); sb.setThumbTintList(ColorStateList.valueOf(AKSEN));
        sb.setProgressBackgroundTintList(ColorStateList.valueOf(0x55FFFFFF));
        sb.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar s, int p, boolean user) { if (user && siap) tCur.setText(UnduhanUtil.waktu((long) vv.getDuration() * p / 1000)); }
            @Override public void onStartTrackingTouch(SeekBar s) { seretSb = true; h.removeCallbacks(sembunyi); }
            @Override public void onStopTrackingTouch(SeekBar s) { seretSb = false; if (siap) vv.seekTo((int) ((long) vv.getDuration() * s.getProgress() / 1000)); jadwalSembunyi(); }
        });
        r1.addView(tCur); r1.addView(sb, new LinearLayout.LayoutParams(0, dp(36), 1f)); r1.addView(tDur);
        bawah.addView(r1, new LinearLayout.LayoutParams(-1, -2));

        LinearLayout r2 = new LinearLayout(this); r2.setOrientation(LinearLayout.HORIZONTAL); r2.setGravity(Gravity.CENTER_VERTICAL | Gravity.END);
        bKec = tv("1.0x", 13, true); bKec.setBackground(bulat(Tema.alfa(AKSEN, 0xCC), 16)); bKec.setTextColor(Tema.di(AKSEN)); bKec.setShadowLayer(0, 0, 0, 0); bKec.setPadding(dp(14), dp(6), dp(14), dp(6));
        bKec.setOnClickListener(v -> gantiKecepatan());
        r2.addView(bKec);
        bRot = ik(Ikon.ROTATE, 44, v -> putar());
        bRot.setOnLongClickListener(v -> { kunci = 0; setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR); Toast.makeText(this, "Rotasi otomatis", Toast.LENGTH_SHORT).show(); return true; });
        LinearLayout.LayoutParams rl = new LinearLayout.LayoutParams(dp(44), dp(44)); rl.leftMargin = dp(10);
        r2.addView(bRot, rl);
        bawah.addView(r2, new LinearLayout.LayoutParams(-1, -2));
        ui.addView(bawah, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));
        root.addView(ui, new FrameLayout.LayoutParams(-1, -1));

        root.setOnApplyWindowInsetsListener((v, ins) -> {
            int l = ins.getSystemWindowInsetLeft(), t = ins.getSystemWindowInsetTop(), r = ins.getSystemWindowInsetRight(), b = ins.getSystemWindowInsetBottom();
            if (Build.VERSION.SDK_INT >= 28 && ins.getDisplayCutout() != null) {
                l = Math.max(l, ins.getDisplayCutout().getSafeInsetLeft()); t = Math.max(t, ins.getDisplayCutout().getSafeInsetTop());
                r = Math.max(r, ins.getDisplayCutout().getSafeInsetRight()); b = Math.max(b, ins.getDisplayCutout().getSafeInsetBottom());
            }
            atas.setPadding(l + dp(6), t + dp(6), r + dp(10), dp(14));
            bawah.setPadding(l + dp(14), dp(18), r + dp(14), b + dp(10));
            return ins;
        });
        setContentView(root);
    }

    private long parse(String s) {
        try {
            String[] a = s.trim().split(":"); long t = 0;
            for (String x : a) t = t * 60 + Long.parseLong(x.trim());
            return t * 1000;
        } catch (Exception e) { return -1; }
    }

    private void kabar(String s) { hud.setText(s); hud.setVisibility(View.VISIBLE); h.removeCallbacks(hilangHud); }

    // ---------- pemutaran ----------
    private void buka(int i, boolean awal) {
        if (i < 0 || i >= daftar.size()) { if (!awal) Toast.makeText(this, i < 0 ? "Ini episode pertama" : "Ini episode terakhir", Toast.LENGTH_SHORT).show(); return; }
        if (!awal) simpanPos();
        idx = i; siap = false;
        String[] x = daftar.get(i), inf = UnduhanUtil.info(x[1]);
        judul.setText(inf[0]); subjudul.setText((inf[1].isEmpty() ? "" : inf[1]) + (inf[2].isEmpty() ? "" : "  ·  " + inf[2]));
        bPrev.setAlpha(i > 0 ? 1f : 0.35f); bNext.setAlpha(i < daftar.size() - 1 ? 1f : 0.35f);
        Uri u = AppBridge.uriDari(x[0], sub);
        if (u == null) { Toast.makeText(this, "File tidak ditemukan", Toast.LENGTH_LONG).show(); finish(); return; }
        vv.setOnPreparedListener(m -> {
            mp = m; siap = true;
            m.setOnVideoSizeChangedListener((p, w, hh) -> { if (w > 0 && hh > 0) { vw = w; vh = hh; } });
            if (m.getVideoWidth() > 0) { vw = m.getVideoWidth(); vh = m.getVideoHeight(); }
            long pos = pref.getLong("pos_" + x[1], 0);
            if (pos > 3000 && pos < vv.getDuration() - 8000) vv.seekTo((int) pos);
            if (mulaiLagi) vv.start();
            terapKecepatan();
            ikonPlay(); tDur.setText(UnduhanUtil.waktu(vv.getDuration()));
            jadwalSembunyi();
        });
        vv.setOnCompletionListener(m -> {
            pref.edit().remove("pos_" + x[1]).apply();
            if (idx < daftar.size() - 1) buka(idx + 1, true); else { ikonPlay(); tampil(true); h.removeCallbacks(sembunyi); }
        });
        vv.setOnErrorListener((m, w, e) -> { Toast.makeText(this, "Video tidak bisa diputar", Toast.LENGTH_LONG).show(); finish(); return true; });
        vv.setVideoURI(u);
        h.removeCallbacks(tik); h.post(tik);
    }

    private void toggle() {
        if (!siap) return;
        if (vv.isPlaying()) { vv.pause(); mulaiLagi = false; h.removeCallbacks(sembunyi); } else { vv.start(); mulaiLagi = true; terapKecepatan(); jadwalSembunyi(); }
        ikonPlay();
    }

    private void ikonPlay() { bPlay.set(siap && vv.isPlaying() ? Ikon.PAUSE : Ikon.PLAY); }

    private void lompat(int ms) {
        if (!siap) return;
        int t = Math.max(0, Math.min(vv.getDuration(), vv.getCurrentPosition() + ms));
        vv.seekTo(t); perbarui();
    }

    private void gantiKecepatan() {
        float[] k = {0.5f, 0.75f, 1f, 1.25f, 1.5f, 2f};
        int n = 0; for (int i = 0; i < k.length; i++) if (Math.abs(k[i] - kecepatan) < 0.01f) n = i;
        kecepatan = k[(n + 1) % k.length];
        bKec.setText((kecepatan == (int) kecepatan ? String.valueOf((int) kecepatan) + ".0" : String.valueOf(kecepatan)) + "x");
        terapKecepatan(); jadwalSembunyi();
    }

    private void terapKecepatan() {
        if (Build.VERSION.SDK_INT >= 23 && mp != null && siap && vv.isPlaying()) {
            try { mp.setPlaybackParams(mp.getPlaybackParams().setSpeed(kecepatan)); } catch (Throwable e) { /* tidak didukung */ }
        }
    }

    private void putar() {
        boolean land = getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        kunci = land ? 2 : 1;
        setRequestedOrientation(land ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        Toast.makeText(this, (land ? "Portrait" : "Landscape") + " (tahan tombol untuk otomatis)", Toast.LENGTH_SHORT).show();
        jadwalSembunyi();
    }

    private void perbarui() {
        if (!siap) return;
        int d = vv.getDuration(), p = vv.getCurrentPosition();
        if (!seretSb && d > 0) { sb.setProgress((int) ((long) p * 1000 / d)); tCur.setText(UnduhanUtil.waktu(p)); }
        sb.setSecondaryProgress(vv.getBufferPercentage() * 10);
        ikonPlay();
        long n = System.currentTimeMillis();
        if (n - simpanT > 5000) { simpanT = n; simpanPos(); }
    }

    private void simpanPos() {
        if (!siap || idx >= daftar.size()) return;
        try { pref.edit().putLong("pos_" + daftar.get(idx)[1], vv.getCurrentPosition()).apply(); } catch (Throwable e) { /* abaikan */ }
    }

    // ---------- tampil/sembunyi kontrol ----------
    private void tampil(boolean t) {
        uiTampil = t;
        ui.animate().alpha(t ? 1f : 0f).setDuration(180).withEndAction(() -> ui.setVisibility(uiTampil ? View.VISIBLE : View.GONE)).start();
        if (t) { ui.setVisibility(View.VISIBLE); jadwalSembunyi(); } else h.removeCallbacks(sembunyi);
    }

    private void jadwalSembunyi() {
        h.removeCallbacks(sembunyi);
        if (siap && vv.isPlaying() && uiTampil) h.postDelayed(sembunyi, 3500);
    }

    private void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) immersive(); }

    // ---------- jendela mengambang ----------
    private void masukPip() {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            float r = Math.max(0.42f, Math.min(2.38f, vw / (float) Math.max(1, vh)));
            enterPictureInPictureMode(new android.app.PictureInPictureParams.Builder().setAspectRatio(new android.util.Rational(Math.round(r * 1000), 1000)).build());
        } catch (Throwable e) { Toast.makeText(this, "Jendela mengambang tidak didukung", Toast.LENGTH_SHORT).show(); }
    }

    @Override protected void onUserLeaveHint() { super.onUserLeaveHint(); if (siap && vv.isPlaying()) masukPip(); }

    @Override public void onPictureInPictureModeChanged(boolean pip, Configuration c) {
        super.onPictureInPictureModeChanged(pip, c);
        ui.setVisibility(pip ? View.GONE : (uiTampil ? View.VISIBLE : View.GONE));
        if (!pip) immersive();
    }

    @Override protected void onStop() {
        super.onStop();
        simpanPos();
        boolean pip = Build.VERSION.SDK_INT >= 24 && isInPictureInPictureMode();
        if (pip) { finish(); return; }          // jendela mengambang ditutup pengguna
        if (siap && vv.isPlaying()) { vv.pause(); ikonPlay(); }
    }

    @Override protected void onDestroy() { h.removeCallbacksAndMessages(null); try { vv.stopPlayback(); } catch (Throwable e) { /* abaikan */ } super.onDestroy(); }
}
