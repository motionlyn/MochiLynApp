# MochiLyn App

Aplikasi Android (`mochilynapp.com`) yang membungkus website MochiLyn. Seluruh file situs ada di dalam APK (folder `www/`), jadi aplikasi tetap terbuka walau domain mati. Fitur yang butuh server (Supabase, bot) tetap memakai internet.

- **Mesin C++** (`app/src/main/cpp`): mesin catur native (port `catur-engine.js`) lewat JNI, dan penulis berkas base64 untuk unduhan. Kalau pustaka gagal dimuat, situs otomatis memakai mesin JavaScript.
- **Overlay** (`app/src/main/assets/mochi`): disuntik ke `index.html` saat aplikasi jalan. Mematikan service worker, mengalihkan unduhan ke `Download/MochiLynFile`, memasang mesin catur native, dan menyetel tata letak versi aplikasi.
- **Izin**: internet, mikrofon, penyimpanan (hanya Android 9 ke bawah).

## Build

Push ke `main` (atau jalankan *Actions → Build APK → Run workflow*). APK keluar di *Artifacts* dan di *Releases*.

Penandatanganan memakai `app/mochilyn-debug.jks` (kunci umum, supaya pembaruan bisa dipasang di atas versi lama). Untuk kunci pribadi, isi secret `KEYSTORE_BASE64`, `KEYSTORE_PASS`, `KEY_ALIAS`, `KEY_PASS`.

## Memperbarui situs di dalam aplikasi

Ganti isi folder `www/` dengan file situs terbaru (tanpa `sw.js`, `*.sql`, folder bot), lalu push.

## Unduhan & update (build 8+)
- Berkas hasil unduhan disimpan di `Download/MochiLynFile`, dengan notifikasi progres (persentase, ukuran) dan ketuk-untuk-buka saat selesai.
- Tombol **Update aplikasi** (menu → Pintasan) mengunduh APK terbaru langsung di dalam aplikasi (progres di jendela update + notifikasi) lalu membuka pemasang Android. Tanpa membuka browser / halaman GitHub.
