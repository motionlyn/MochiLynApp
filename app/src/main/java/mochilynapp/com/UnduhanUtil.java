package mochilynapp.com;

import java.util.Comparator;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Pembantu nama berkas unduhan: "[MochiLyn]-Judul-Ep 1-(720p).mp4". */
final class UnduhanUtil {
    private UnduhanUtil() {}
    private static final Pattern POLA = Pattern.compile("^\\[[^\\]]*\\]-(.+)-((?:S\\d+ )?Ep [^-]+?)-\\((\\d+)p\\)\\.[a-z0-9]+$", Pattern.CASE_INSENSITIVE);

    /** {anime, episode, kualitas}; episode/kualitas bisa kosong. */
    static String[] info(String name) {
        Matcher m = POLA.matcher(name == null ? "" : name);
        if (m.matches()) return new String[]{m.group(1), m.group(2), m.group(3) + "p"};
        return new String[]{(name == null ? "" : name).replaceAll("\\.[A-Za-z0-9]+$", ""), "", ""};
    }

    static String ukuran(long b) {
        if (b >= 1024L * 1024 * 1024) return String.format(java.util.Locale.US, "%.2f GB", b / 1073741824.0);
        if (b >= 1024L * 1024) return String.format(java.util.Locale.US, "%.1f MB", b / 1048576.0);
        return Math.max(1, b / 1024) + " KB";
    }

    static String waktu(long ms) {
        long s = Math.max(0, ms / 1000), h = s / 3600, m = (s % 3600) / 60, d = s % 60;
        return h > 0 ? String.format(java.util.Locale.US, "%d:%02d:%02d", h, m, d) : String.format(java.util.Locale.US, "%02d:%02d", m, d);
    }

    static String lalu(long detik) {
        long d = System.currentTimeMillis() / 1000 - detik;
        if (d < 60) return "baru saja";
        if (d < 3600) return (d / 60) + " menit lalu";
        if (d < 86400) return (d / 3600) + " jam lalu";
        if (d < 86400L * 30) return (d / 86400) + " hari lalu";
        return (d / (86400L * 30)) + " bulan lalu";
    }

    /** Urut alami: "Ep 2" sebelum "Ep 10". */
    static final Comparator<String> ALAMI = (a, b) -> {
        int i = 0, j = 0;
        while (i < a.length() && j < b.length()) {
            char x = a.charAt(i), y = b.charAt(j);
            if (Character.isDigit(x) && Character.isDigit(y)) {
                int i2 = i, j2 = j;
                while (i2 < a.length() && Character.isDigit(a.charAt(i2))) i2++;
                while (j2 < b.length() && Character.isDigit(b.charAt(j2))) j2++;
                java.math.BigInteger p = new java.math.BigInteger(a.substring(i, i2)), q = new java.math.BigInteger(b.substring(j, j2));
                int c = p.compareTo(q); if (c != 0) return c;
                i = i2; j = j2;
            } else {
                int c = Character.compare(Character.toLowerCase(x), Character.toLowerCase(y)); if (c != 0) return c;
                i++; j++;
            }
        }
        return Integer.compare(a.length() - i, b.length() - j);
    };
}
