package mochilynapp.com;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.os.Build;
import android.os.SystemClock;

import java.util.concurrent.atomic.AtomicInteger;

/** Notifikasi unduhan dengan persentase (kanal "Unduhan"). Semua panggilan aman dipanggil dari thread mana pun; gagal menampilkan = diabaikan. */
final class Notif {
    private static final String CH = "mochi_unduh";
    private static final AtomicInteger SEQ = new AtomicInteger(2000);

    private Notif() { }

    static void init(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && nm.getNotificationChannel(CH) == null) {
                NotificationChannel ch = new NotificationChannel(CH, "Unduhan", NotificationManager.IMPORTANCE_LOW);
                ch.setDescription("Progres unduhan berkas dan pembaruan aplikasi");
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
        } catch (Throwable e) { /* abaikan */ }
    }

    static String ukuran(long b) {
        if (b < 1024) return b + " B";
        if (b < 1024L * 1024) return String.format(java.util.Locale.US, "%.0f KB", b / 1024.0);
        if (b < 1024L * 1024 * 1024) return String.format(java.util.Locale.US, "%.1f MB", b / 1048576.0);
        return String.format(java.util.Locale.US, "%.2f GB", b / 1073741824.0);
    }

    private static Notification.Builder dasar(Context c) {
        return Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CH) : new Notification.Builder(c);
    }

    private static void kirim(Context c, int id, Notification.Builder b) {
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(id, b.build());
        } catch (Throwable e) { /* izin notifikasi ditolak / gagal */ }
    }

    /** Satu unduhan = satu notifikasi. naik() dibatasi ±3x per detik. */
    static final class Lacak {
        private final Context c;
        final int id = SEQ.incrementAndGet();
        private final String judul;
        private long last = 0;
        private volatile boolean tutup = false;

        Lacak(Context ctx, String judul) {
            this.c = ctx.getApplicationContext();
            this.judul = judul;
            init(c);
            tampil(-1, 0, 0);
        }

        private void tampil(int pct, long done, long total) {
            Notification.Builder b = dasar(c).setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle(judul).setOngoing(true).setOnlyAlertOnce(true).setAutoCancel(false);
            if (pct < 0) {
                b.setContentText(done > 0 ? "Mengunduh… " + ukuran(done) : "Mengunduh…").setProgress(0, 0, true);
            } else {
                b.setContentText(pct + "%  ·  " + ukuran(done) + " / " + ukuran(total)).setSubText(pct + "%").setProgress(100, pct, false);
            }
            kirim(c, id, b);
        }

        void naik(long done, long total) {
            if (tutup) return;
            long now = SystemClock.uptimeMillis();
            if (now - last < 350) return;
            last = now;
            tampil(total > 0 ? (int) Math.min(100, done * 100 / total) : -1, done, total);
        }

        void selesai(String teks, PendingIntent buka) {
            tutup = true;
            Notification.Builder b = dasar(c).setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle(judul).setContentText(teks).setSubText("100%").setOngoing(false).setAutoCancel(true).setProgress(0, 0, false);
            if (buka != null) b.setContentIntent(buka);
            kirim(c, id, b);
        }

        void gagal(String teks) {
            tutup = true;
            Notification.Builder b = dasar(c).setSmallIcon(android.R.drawable.stat_notify_error)
                .setContentTitle(judul).setContentText(teks).setOngoing(false).setAutoCancel(true).setProgress(0, 0, false);
            kirim(c, id, b);
        }
    }
}
