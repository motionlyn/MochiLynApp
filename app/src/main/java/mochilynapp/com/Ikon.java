package mochilynapp.com;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.view.View;

/** Ikon sederhana yang digambar sendiri (tanpa berkas gambar) untuk layar Unduhan & pemutar. */
public class Ikon extends View {
    public static final int PLAY = 0, PAUSE = 1, BACK = 2, NEXT = 3, PREV = 4, REW = 5, FWD = 6, PIP = 7, ROTATE = 8, TRASH = 9;
    private int tipe;
    private int warna = 0xFFFFFFFF;
    private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);

    public Ikon(Context c, int tipe) { super(c); this.tipe = tipe; setClickable(true); }

    public void set(int t) { tipe = t; invalidate(); }
    public void warna(int c) { warna = c; invalidate(); }

    private void panah(Canvas c, boolean maju, boolean teks) {
        RectF r = new RectF(4, 4, 20, 20);
        p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(1.9f); p.setStrokeCap(Paint.Cap.ROUND);
        float mulai = 20, sapu = 290;
        c.drawArc(r, mulai, sapu, false, p);
        double a = Math.toRadians(mulai + sapu);
        float px = (float) (12 + 8 * Math.cos(a)), py = (float) (12 + 8 * Math.sin(a));
        float tx = (float) -Math.sin(a), ty = (float) Math.cos(a), nx = (float) Math.cos(a), ny = (float) Math.sin(a);
        Path h = new Path();
        h.moveTo(px + tx * 4.2f, py + ty * 4.2f);
        h.lineTo(px + nx * 3.6f, py + ny * 3.6f);
        h.lineTo(px - nx * 3.6f, py - ny * 3.6f);
        h.close();
        p.setStyle(Paint.Style.FILL);
        c.drawPath(h, p);
    }

    @Override protected void onDraw(Canvas c) {
        float s = Math.min(getWidth(), getHeight()) / 24f;
        c.save();
        c.translate((getWidth() - 24 * s) / 2f, (getHeight() - 24 * s) / 2f);
        c.scale(s, s);
        p.setColor(warna); p.setStyle(Paint.Style.FILL); p.setStrokeJoin(Paint.Join.ROUND); p.setStrokeCap(Paint.Cap.ROUND);
        Path q = new Path();
        switch (tipe) {
            case PLAY: q.moveTo(8, 5); q.lineTo(19, 12); q.lineTo(8, 19); q.close(); c.drawPath(q, p); break;
            case PAUSE: c.drawRoundRect(new RectF(6, 5, 10.5f, 19), 1, 1, p); c.drawRoundRect(new RectF(13.5f, 5, 18, 19), 1, 1, p); break;
            case BACK:
                p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(2.4f);
                q.moveTo(15, 5); q.lineTo(8, 12); q.lineTo(15, 19); c.drawPath(q, p); break;
            case NEXT: q.moveTo(6, 6); q.lineTo(15, 12); q.lineTo(6, 18); q.close(); c.drawPath(q, p); c.drawRect(16, 6, 18.2f, 18, p); break;
            case PREV: q.moveTo(18, 6); q.lineTo(9, 12); q.lineTo(18, 18); q.close(); c.drawPath(q, p); c.drawRect(5.8f, 6, 8, 18, p); break;
            case FWD: case REW:
                if (tipe == REW) { c.save(); c.scale(-1, 1, 12, 12); panah(c, false, false); c.restore(); } else panah(c, true, false);
                p.setStyle(Paint.Style.FILL); p.setTextSize(7.2f); p.setTextAlign(Paint.Align.CENTER); p.setFakeBoldText(true);
                c.drawText("10", 12, 14.6f, p); p.setFakeBoldText(false);
                break;
            case PIP:
                p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(1.9f);
                c.drawRoundRect(new RectF(3, 5, 21, 19), 2.5f, 2.5f, p);
                p.setStyle(Paint.Style.FILL);
                c.drawRoundRect(new RectF(12, 11.5f, 19, 17), 1.2f, 1.2f, p);
                break;
            case ROTATE:
                panah(c, true, false);
                p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(1.6f);
                c.drawRoundRect(new RectF(9, 8.5f, 15, 15.5f), 1.2f, 1.2f, p);
                break;
            case TRASH:
                p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(1.9f);
                c.drawLine(4.5f, 7, 19.5f, 7, p); c.drawLine(9.5f, 4, 14.5f, 4, p); c.drawLine(9.5f, 4, 9.5f, 7, p); c.drawLine(14.5f, 4, 14.5f, 7, p);
                q.moveTo(6.5f, 7); q.lineTo(7.5f, 19.5f); q.lineTo(16.5f, 19.5f); q.lineTo(17.5f, 7); c.drawPath(q, p);
                c.drawLine(10.2f, 10.5f, 10.2f, 16.5f, p); c.drawLine(13.8f, 10.5f, 13.8f, 16.5f, p);
                break;
            default: break;
        }
        c.restore();
    }
}
