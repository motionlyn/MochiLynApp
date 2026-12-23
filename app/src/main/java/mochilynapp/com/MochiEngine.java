package mochilynapp.com;

/** Jembatan JNI ke mesin C++ (chess.cpp). Semua pemanggilan aman: kalau pustaka gagal dimuat, ok == false dan situs memakai mesin JavaScript. */
public final class MochiEngine {
    public static volatile boolean ok = false;
    private MochiEngine() {}

    public static void load() {
        try { System.loadLibrary("mochiengine"); ok = true; } catch (Throwable t) { ok = false; }
    }

    public static native String nChessThink(String startFen, String moves, int depth, int timeMs, int noise, double lengah, boolean easy, String bonus);
    public static native void nChessStop();
    public static native int nWriteB64(int fd, String data);
    public static native String nInfo();
}
