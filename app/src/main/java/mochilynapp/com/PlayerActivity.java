package mochilynapp.com;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.MediaController;
import android.widget.TextView;
import android.widget.Toast;
import android.widget.VideoView;

/** Pemutar bawaan aplikasi untuk file di Download/MochiLynFile (layar penuh landscape, geser, jendela mengambang PiP). */
public class PlayerActivity extends Activity {
    private VideoView vv;
    private int pos = 0;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        FrameLayout fl = new FrameLayout(this);
        fl.setBackgroundColor(Color.BLACK);
        vv = new VideoView(this);
        fl.addView(vv, new FrameLayout.LayoutParams(-1, -1, Gravity.CENTER));
        TextView judul = new TextView(this);
        judul.setTextColor(Color.WHITE); judul.setTextSize(13); judul.setPadding(24, 16, 24, 16);
        judul.setShadowLayer(4, 0, 0, Color.BLACK);
        String nm = getIntent().getStringExtra("nama");
        judul.setText(nm == null ? "" : nm);
        fl.addView(judul, new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.START));
        setContentView(fl);
        immersive();

        String u = getIntent().getStringExtra("uri");
        if (u == null) { finish(); return; }
        if (b != null) pos = b.getInt("pos", 0);
        MediaController mc = new MediaController(this);
        mc.setAnchorView(vv);
        vv.setMediaController(mc);
        vv.setOnPreparedListener(mp -> { if (pos > 0) vv.seekTo(pos); vv.start(); });
        vv.setOnCompletionListener(mp -> { /* biarkan di akhir; ketuk untuk kontrol */ });
        vv.setOnErrorListener((mp, w, x) -> { Toast.makeText(this, "Video tidak bisa diputar", Toast.LENGTH_LONG).show(); finish(); return true; });
        vv.setVideoURI(Uri.parse(u));
    }

    private void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) immersive(); }

    /** Tombol Home saat video berjalan -> jendela mengambang (Android 8+). */
    @Override protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (Build.VERSION.SDK_INT >= 26 && vv != null && vv.isPlaying()) {
            try { enterPictureInPictureMode(new android.app.PictureInPictureParams.Builder().setAspectRatio(new android.util.Rational(16, 9)).build()); } catch (Throwable e) { /* abaikan */ }
        }
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); if (vv != null) b.putInt("pos", vv.getCurrentPosition()); }
    @Override protected void onStop() {
        super.onStop();
        if (Build.VERSION.SDK_INT >= 24 && isInPictureInPictureMode()) { if (vv != null) vv.stopPlayback(); finish(); }
    }
    @Override protected void onDestroy() { if (vv != null) vv.stopPlayback(); super.onDestroy(); }
}
