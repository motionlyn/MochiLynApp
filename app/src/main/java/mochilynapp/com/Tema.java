package mochilynapp.com;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;

/** Warna tema situs (dikirim overlay JS lewat bridge) yang dipakai layar asli: Unduhan & pemutar. */
final class Tema {
    int bg = 0xFF1E0A1A, kartu = 0xFF2E1228, teks = 0xFFFFFFFF, aksen = 0xFFFF5FA2;

    static Tema muat(Context c) {
        Tema t = new Tema();
        try {
            SharedPreferences p = c.getSharedPreferences("mochi", Context.MODE_PRIVATE);
            if (p.contains("t_bg")) { t.bg = p.getInt("t_bg", t.bg); t.teks = p.getInt("t_ink", t.teks); t.kartu = p.getInt("t_card", t.kartu); t.aksen = p.getInt("t_acc", t.aksen); }
        } catch (Throwable e) { /* pakai bawaan */ }
        return t;
    }

    static void simpan(Context c, int bg, int ink, int card, int acc) {
        c.getSharedPreferences("mochi", Context.MODE_PRIVATE).edit().putInt("t_bg", bg | 0xFF000000).putInt("t_ink", ink | 0xFF000000).putInt("t_card", card | 0xFF000000).putInt("t_acc", acc | 0xFF000000).apply();
    }

    static boolean terang(int c) { return (0.299 * Color.red(c) + 0.587 * Color.green(c) + 0.114 * Color.blue(c)) > 150; }
    /** Warna isi (ikon/teks) yang terbaca di atas warna x. */
    static int di(int x) { return terang(x) ? 0xFF1A1A1A : 0xFFFFFFFF; }
    static int alfa(int c, int a) { return (c & 0x00FFFFFF) | (a << 24); }
}
