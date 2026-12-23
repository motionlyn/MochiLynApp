/* RPG Open-World v14 (+ joystick analog, musik & efek suara, NPC berjalan, gaya visual novel anime, misi warga): mancing, mining batu/ore, tebang pohon, crafting, masak, makan, perlengkapan, senjata,
   siang/malam (ganti tiap 10 menit waktu real), darah & lapar, hewan buruan (kulit & daging).
   Memakai helper app.js dan games.js. Peta: data/rpg-map.json. Progres: rpg-v2-setup.sql (server) + localStorage (cadangan). */
let RPGMAP = null;

const RPG_SLOT = { senjata: 'Senjata', kepala: 'Kepala', badan: 'Badan', kaki: 'Kaki', tas: 'Tas' };
const RPG_AXE = [1, 2, 3, 5], RPG_PICK = [0, 2, 3, 5];
const RPG_IT = {
  kayu: { n: 'Kayu', c: '#A47148' }, batu: { n: 'Batu', c: '#8A929E' }, bara: { n: 'Batu Bara', c: '#1B1B21' },
  bijihbesi: { n: 'Bijih Besi', c: '#C9784A' }, bijihemas: { n: 'Bijih Emas', c: '#F4B400' },
  besi: { n: 'Besi Batangan', c: '#C9D1D9' }, emas: { n: 'Emas Batangan', c: '#FFD23F' },
  serat: { n: 'Serat', c: '#9CCB6A' }, kulit: { n: 'Kulit', c: '#B5835A' },
  sandal: { n: 'Sandal Bekas', c: '#7A6A55', d: 'Cuma sandal. Tidak berguna.' },
  apel: { n: 'Apel', c: '#E63946', f: [12, 0] }, dagingm: { n: 'Daging Mentah', c: '#E8707A', f: [10, -6] },
  ikan: { n: 'Ikan', c: '#6FA8F0', f: [8, -3] }, ikanbesar: { n: 'Ikan Besar', c: '#3A7BD5', f: [14, -3] },
  daging: { n: 'Daging Panggang', c: '#A0522D', f: [35, 4] }, ikanb: { n: 'Ikan Bakar', c: '#E0A458', f: [28, 3] },
  ikanbesarb: { n: 'Ikan Besar Bakar', c: '#D98A2B', f: [42, 5] }, apelb: { n: 'Apel Panggang', c: '#C0392B', f: [18, 6] },
  obor: { n: 'Obor', c: '#FF9F1C', d: 'Cahaya lebih luas saat malam (cukup dibawa).' },
  pancing: { n: 'Pancing', c: '#6B4423', t: ['rod', 1] },
  kapak1: { n: 'Kapak Kayu', c: '#A47148', t: ['axe', 1] }, kapak2: { n: 'Kapak Batu', c: '#9AA0AA', t: ['axe', 2] }, kapak3: { n: 'Kapak Besi', c: '#C9D1D9', t: ['axe', 3] },
  beliung1: { n: 'Beliung Kayu', c: '#A47148', t: ['pick', 1] }, beliung2: { n: 'Beliung Batu', c: '#9AA0AA', t: ['pick', 2] }, beliung3: { n: 'Beliung Besi', c: '#C9D1D9', t: ['pick', 3] },
  pedang1: { n: 'Pedang Kayu', c: '#A47148', w: [3, 1, 420] }, pedang2: { n: 'Pedang Batu', c: '#9AA0AA', w: [5, 1, 420] },
  pedang3: { n: 'Pedang Besi', c: '#C9D1D9', w: [8, 1, 420] }, pedang4: { n: 'Pedang Emas', c: '#FFD23F', w: [11, 1, 420] },
  tombak: { n: 'Tombak', c: '#C79A6B', w: [6, 2, 650] },
  topi: { n: 'Topi Kulit', c: '#B5835A', a: ['kepala', 1] }, baju: { n: 'Baju Kulit', c: '#B5835A', a: ['badan', 2] }, sepatu: { n: 'Sepatu Kulit', c: '#B5835A', a: ['kaki', 1] },
  tas: { n: 'Tas Kulit', c: '#8C6A3F', a: ['tas', 0] },
  helmbesi: { n: 'Helm Besi', c: '#C9D1D9', a: ['kepala', 3] }, bajubesi: { n: 'Baju Besi', c: '#C9D1D9', a: ['badan', 5] }, sepatubesi: { n: 'Sepatu Besi', c: '#C9D1D9', a: ['kaki', 2] },
  meja: { n: 'Meja Kerja', c: '#A47148', p: 1 }, api: { n: 'Api Unggun', c: '#FF7A00', p: 1 }, tungku: { n: 'Tungku', c: '#7C828C', p: 1 }
};
const RPG_ST = { meja: 'Meja Kerja', api: 'Api Unggun', tungku: 'Tungku' };
// [kategori, grup, hasil, jumlah, bahan, stasiun]
const RPG_REC = [
  ['buat', 'Bangunan', 'meja', 1, { kayu: 8 }, null], ['buat', 'Bangunan', 'api', 1, { kayu: 4, batu: 3 }, null], ['buat', 'Bangunan', 'tungku', 1, { batu: 12 }, null],
  ['buat', 'Alat', 'obor', 1, { kayu: 2, bara: 1 }, null], ['buat', 'Alat', 'pancing', 1, { kayu: 3, serat: 3 }, null],
  ['buat', 'Alat', 'kapak1', 1, { kayu: 4, serat: 2 }, null], ['buat', 'Alat', 'beliung1', 1, { kayu: 4, serat: 2 }, null],
  ['buat', 'Alat', 'kapak2', 1, { kayu: 2, batu: 3, serat: 2 }, 'meja'], ['buat', 'Alat', 'beliung2', 1, { kayu: 2, batu: 3, serat: 2 }, 'meja'],
  ['buat', 'Alat', 'kapak3', 1, { kayu: 2, besi: 3 }, 'meja'], ['buat', 'Alat', 'beliung3', 1, { kayu: 2, besi: 3 }, 'meja'],
  ['buat', 'Senjata', 'pedang1', 1, { kayu: 5, serat: 1 }, null], ['buat', 'Senjata', 'pedang2', 1, { kayu: 2, batu: 4, serat: 1 }, 'meja'],
  ['buat', 'Senjata', 'tombak', 1, { kayu: 3, batu: 2, serat: 2 }, 'meja'], ['buat', 'Senjata', 'pedang3', 1, { kayu: 2, besi: 4 }, 'meja'],
  ['buat', 'Senjata', 'pedang4', 1, { kayu: 2, emas: 3, besi: 2 }, 'meja'],
  ['buat', 'Perlengkapan', 'topi', 1, { kulit: 3, serat: 1 }, 'meja'], ['buat', 'Perlengkapan', 'baju', 1, { kulit: 6, serat: 2 }, 'meja'],
  ['buat', 'Perlengkapan', 'sepatu', 1, { kulit: 4, serat: 1 }, 'meja'], ['buat', 'Perlengkapan', 'tas', 1, { kulit: 6, serat: 3 }, 'meja'],
  ['buat', 'Perlengkapan', 'helmbesi', 1, { besi: 4 }, 'meja'], ['buat', 'Perlengkapan', 'bajubesi', 1, { besi: 7 }, 'meja'], ['buat', 'Perlengkapan', 'sepatubesi', 1, { besi: 4 }, 'meja'],
  ['masak', 'Masak', 'daging', 1, { dagingm: 1 }, 'api'], ['masak', 'Masak', 'ikanb', 1, { ikan: 1 }, 'api'],
  ['masak', 'Masak', 'ikanbesarb', 1, { ikanbesar: 1 }, 'api'], ['masak', 'Masak', 'apelb', 1, { apel: 1 }, 'api'],
  ['masak', 'Lebur', 'besi', 1, { bijihbesi: 2, bara: 1 }, 'tungku'], ['masak', 'Lebur', 'emas', 1, { bijihemas: 2, bara: 1 }, 'tungku']
];
const RPG_ORE = { c: { t: 1, id: 'bara', hp: 8 }, i: { t: 2, id: 'bijihbesi', hp: 12, need: 'Beliung Batu atau lebih baik' }, g: { t: 3, id: 'bijihemas', hp: 16, need: 'Beliung Besi' } };
const RPG_ANI = {
  kelinci: { n: 'Kelinci', hp: 4, spd: 5.5, flee: 1, drop: [['dagingm', 1, 1], ['kulit', 0, 1]] },
  rusa: { n: 'Rusa', hp: 12, spd: 5, flee: 1, drop: [['dagingm', 2, 3], ['kulit', 1, 2]] },
  babi: { n: 'Babi Hutan', hp: 16, spd: 4.2, fight: 1, dmg: 5, drop: [['dagingm', 2, 3], ['kulit', 1, 2]] },
  serigala: { n: 'Serigala', hp: 20, spd: 5, hostile: 1, dmg: 9, drop: [['dagingm', 1, 2], ['kulit', 1, 3]] }
};
/* ---------- misi warga + reaksi Mochi-chan ---------- */
// need: ['bring', item, jumlah] | ['kill', hewan, jumlah] | ['visit', nama NPC]
const RPG_Q = {
  'Warga Mochi': { id: 'q_kayu', title: 'Kayu untuk Kota', need: ['bring', 'kayu', 10], reward: { meja: 1, apel: 3 },
    offer: [['Selamat datang, petualang! Aku Mochi, penjaga Kota Mochi.', 'happy'], ['Kota lagi butuh kayu buat perbaikan jembatan. Bisa bantu kumpulin 10 Kayu?', 'normal']],
    ok: 'Yay, makasih ya! Tebang pohon pakai tombol A (tahan). Aku tunggu di sini~', remind: 'Kayunya belum cukup nih. Tebang pohon di sekitar sini ya.',
    ready: 'Wah, kayunya sudah lengkap! Kamu hebat banget!', thanks: 'Terima kasih banyak! Ini hadiah kecil dariku, pakai baik-baik ya!' },
  'Warga Sakura': { id: 'q_serat', title: 'Serat untuk Kain', need: ['bring', 'serat', 6], reward: { topi: 1 },
    offer: [['Ara~ aku lagi menjahit pita sakura, tapi seratnya habis.', 'sad'], ['Bisa carikan 6 Serat? Petik bunga atau tebang pohon, nanti dapat.', 'normal']],
    ok: 'Makasih! Aku akan menunggu dengan sabar~', remind: 'Seratnya belum cukup ya. Coba petik bunga-bunga di sekitar sini.',
    ready: 'Seratnya banyak sekali! Cantik, cantik!', thanks: 'Sebagai tanda terima kasih, ambil topi buatanku ini ya!' },
  'Warga Biru': { id: 'q_ikan', title: 'Ikan Segar', need: ['bring', 'ikan', 3], reward: { ikanbesarb: 2 },
    offer: [['Haah, perutku keroncongan... tapi aku malas mancing.', 'sad'], ['Tolong dapatkan 3 Ikan buatku dong? Nanti kubalas dengan makanan enak!', 'happy']],
    ok: 'Asyik! Mancing di air, tekan A pas ikan menggigit ya!', remind: 'Ikannya belum cukup. Butuh Pancing, lempar ke air.',
    ready: 'Ikan segar! Kamu penyelamat perutku!', thanks: 'Nih, Ikan Besar Bakar buatmu. Hangat-hangat lho!' },
  'Warga Kayu': { id: 'q_kayu2', title: 'Persediaan Hutan', need: ['bring', 'kayu', 15], reward: { kapak2: 1 },
    offer: [['Musim dingin sebentar lagi, desa butuh banyak kayu bakar.', 'normal'], ['Kumpulkan 15 Kayu untukku, nanti kuberi kapak yang lebih tajam.', 'happy']],
    ok: 'Bagus! Hutan di sekitar sini penuh pohon, tebang sepuasnya.', remind: 'Masih kurang kayunya. Hutan ada di sekitar desa.',
    ready: 'Kayunya banyak sekali! Desa jadi hangat tahun ini.', thanks: 'Ini Kapak Batu hasil karyaku. Pakailah!' },
  'Warga Batu': { id: 'q_batu', title: 'Batu untuk Tembok', need: ['bring', 'batu', 12], reward: { beliung2: 1 },
    offer: [['Tembok desa retak lagi. Aku butuh banyak batu untuk memperbaikinya.', 'normal'], ['Bisa tolong bawakan 12 Batu? Buat Beliung dulu di Meja Kerja kalau belum punya.', 'happy']],
    ok: 'Mantap! Batu ada di pegunungan dekat sini.', remind: 'Batunya belum cukup. Pakai Beliung untuk memecah batu.',
    ready: 'Batunya lengkap! Temboknya bakal kokoh lagi.', thanks: 'Terima kasih! Ini Beliung Batu, lebih kuat dari yang kayu.' },
  'Warga Senja': { id: 'q_apel', title: 'Apel Senja', need: ['bring', 'apel', 5], reward: { obor: 2 },
    offer: [['Setiap sore aku bikin selai apel buat para pelancong.', 'happy'], ['Tapi apelnya habis... bisa carikan 5 Apel? Dari pohon kadang jatuh apel.', 'normal']],
    ok: 'Terima kasih ya! Tebang pohon, kadang ada apelnya.', remind: 'Apelnya belum cukup. Coba tebang pohon lagi.',
    ready: 'Apelnya merah dan segar! Selai kali ini pasti enak.', thanks: 'Ini Obor buatmu, supaya malam hari tidak gelap.' },
  'Warga Utara': { id: 'q_kelinci', title: 'Kelinci Nakal', need: ['kill', 'kelinci', 2], reward: { baju: 1 },
    offer: [['Kelinci-kelinci memakan kebun sayurku di utara...', 'sad'], ['Kalahkan 2 Kelinci di luar desa ya. Aku kasih baju hangat sebagai upah.', 'normal']],
    ok: 'Makasih! Kelinci ada di rerumputan luar desa.', remind: 'Kelincinya belum cukup dikalahkan. Cari di rumput luar desa.',
    ready: 'Kebunku aman sekarang! Terima kasih ya!', thanks: 'Ini Baju Kulit, buatan sendiri. Hangat lho!' },
  'Penjaga Hutan': { id: 'q_serigala', title: 'Raja Malam', need: ['kill', 'serigala', 1], reward: { pedang3: 1 },
    offer: [['Waspada! Serigala makin berani mendekati desa saat malam.', 'shock'], ['Kalahkan 1 Serigala. Hati-hati, gigitannya sakit! Bawa senjata dan baju.', 'normal']],
    ok: 'Semoga berhasil! Serigala keluar waktu malam hari.', remind: 'Serigalanya belum kamu kalahkan. Mereka keluar malam hari.',
    ready: 'Kamu berhasil! Hutan jadi lebih aman.', thanks: 'Kamu pantas memegang Pedang Besi ini. Jaga baik-baik!' },
  'Nelayan': { id: 'q_ikanbesar', title: 'Ikan Besar', need: ['bring', 'ikanbesar', 2], reward: { tombak: 1 },
    offer: [['Hehe, aku nelayan tua. Mau tantangan?', 'happy'], ['Bawakan 2 Ikan Besar. Kalau berhasil, kuberi tombak simpananku!', 'normal']],
    ok: 'Semangat! Ikan besar jarang muncul, sabar ya.', remind: 'Ikan besarnya belum ada dua. Teruslah memancing.',
    ready: 'Besar-besar sekali! Kamu nelayan sejati!', thanks: 'Ini Tombak simpananku. Jangkauannya dua petak!' },
  'Pengembara': { id: 'q_pesan', title: 'Pesan untuk Senja', need: ['visit', 'Warga Senja'], reward: { tas: 1 },
    offer: [['Aku lagi capek dan kakiku sakit...', 'sad'], ['Bisa kamu antar salamku ke Warga Senja di Desa Senja, selatan sana? Nanti kuberi tas.', 'normal']],
    ok: 'Terima kasih! Desa Senja ada di selatan kota.', remind: 'Kamu belum menemui Warga Senja. Desanya di selatan.',
    ready: 'Warga Senja membalas salamku? Senangnya!', thanks: 'Ini Tas Kulit tambahan dariku. Muat lebih banyak barang!' },
  'Koki Mochi': { id: 'q_daging', title: 'Bahan Masakan', need: ['bring', 'dagingm', 2], reward: { daging: 3 },
    offer: [['Hari ini restoranku kehabisan daging!', 'shock'], ['Bawakan 2 Daging Mentah dari hewan buruan, nanti kuberi daging panggang.', 'normal']],
    ok: 'Makasih! Kalahkan kelinci, rusa, atau babi hutan ya.', remind: 'Dagingnya belum cukup. Buru hewan di luar kota.',
    ready: 'Dagingnya segar! Aku bisa masak lagi!', thanks: 'Ini daging panggang buatku sendiri. Selamat makan!' },
  'Pemburu': { id: 'q_babi', title: 'Babi Hutan', need: ['kill', 'babi', 1], reward: { kulit: 5, serat: 3 },
    offer: [['Babi hutan merusak perangkapku. Mereka galak sekali.', 'normal'], ['Kalahkan 1 Babi Hutan, nanti kubagi kulit dan serat.', 'happy']],
    ok: 'Hati-hati ya, mereka menyerudukmu kalau diganggu.', remind: 'Babi hutannya belum kamu kalahkan.',
    ready: 'Kerja bagus! Perangkapku aman sekarang.', thanks: 'Ambil Kulit dan Serat ini sebagai bayaran!' }
};
const QBY = {};
for (const k in RPG_Q) { RPG_Q[k].giver = k; QBY[RPG_Q[k].id] = RPG_Q[k]; }
// reaksi singkat Mochi-chan (muncul saat berinteraksi dengan apa pun)
const RPG_MINI = {
  chop: { e: 'happy', t: ['Yosh! Pohonnya tumbang~', 'Kayunya dapat! Kerja bagus!'] },
  mine: { e: 'happy', t: ['Tang! Batunya pecah!', 'Semangat nambangnya!'] },
  ore: { e: 'shock', t: ['Wah, ada bijih! Beruntung banget~', 'Kilauan itu... bijih langka!'], cd: 8000 },
  flower: { e: 'happy', t: ['Bunganya cantik ya~', 'Harum sekali!'] },
  water: { e: 'normal', t: ['Tenang... tunggu ikannya menggigit.', 'Sabar ya, ikannya lagi malu-malu.'] },
  fish: { e: 'happy', t: ['Dapat ikan! Enak dibakar nih~', 'Hebat, kailnya berhasil!'], cd: 8000 },
  sandal: { e: 'shock', t: ['Eh... sandal? Hehe, sial deh.'], cd: 0 },
  kill: { e: 'happy', t: ['Hebat! Dia kalah!', 'Menang! Jangan lupa ambil dagingnya~'], cd: 7000 },
  hurt: { e: 'shock', t: ['Awas! Kamu terluka!', 'Aduh, hati-hati!'], cd: 12000 },
  eat: { e: 'happy', t: ['Nyam nyam~ enak!', 'Kenyang, kenyang~'], cd: 15000 },
  hungry: { e: 'sad', t: ['Perutmu bunyi... makan dulu yuk!'], cd: 0 },
  die: { e: 'sad', t: ['Kamu pingsan... tenang, aku jaga di Kota Mochi.'], cd: 0 },
  night: { e: 'shock', t: ['Malam tiba! Serigala keluar, hati-hati ya!'], cd: 0 },
  day: { e: 'happy', t: ['Pagi! Matahari terbit, semangat!'], cd: 0 }
};
const RPG_DAY = 600000; // siang 10 menit, malam 10 menit (jam nyata, sama untuk semua pemain)
function rpgDay() {
  const t = Date.now() % (2 * RPG_DAY), night = t >= RPG_DAY, T = 30000;
  let dark = night ? 1 : 0;
  if (!night && t > RPG_DAY - T) dark = (t - (RPG_DAY - T)) / T;
  if (night && t > 2 * RPG_DAY - T) dark = 1 - (t - (2 * RPG_DAY - T)) / T;
  return { night, dark, rem: Math.ceil(((night ? 2 * RPG_DAY : RPG_DAY) - t) / 1000) };
}
const rpgDesc = id => {
  const i = RPG_IT[id]; if (!i) return '';
  if (i.f) return `+${i.f[0]} lapar` + (i.f[1] > 0 ? `, +${i.f[1]} darah` : i.f[1] < 0 ? `, ${i.f[1]} darah (mentah)` : '');
  if (i.w) return `Serangan ${i.w[0]}` + (i.w[1] > 1 ? ', jarak 2 petak' : '');
  if (i.a) return i.a[0] === 'tas' ? '+10 slot tas' : `Pertahanan ${i.a[1]}`;
  if (i.t) return i.t[0] === 'rod' ? 'Memancing di air' : i.t[0] === 'axe' ? `Menebang pohon (tingkat ${i.t[1]})` : `Menambang batu & bijih (tingkat ${i.t[1]})`;
  if (i.p) return 'Letakkan di depanmu';
  return i.d || '';
};

async function rpgStart() {
  document.title = 'RPG Open-World';
  let M, me;
  try {
    M = RPGMAP || (RPGMAP = await (await fetch('data/rpg-map.json?v=15')).json());
    me = await gRpc('rpg_masuk');
  } catch (e) { app.innerHTML = `<a class="back" href="#games">Games</a><p class="note">${esc(gNet(e))}</p>`; return; }
  if (me.error) { app.innerHTML = `<a class="back" href="#games">Games</a><p class="note">${esc(gErr(me))}</p>`; return; }
  if (location.hash !== '#games/rpg') return;

  app.innerHTML = `<div class="rpg-root"><a class="back" href="#games">Games</a>
    <div class="rpg-hud"><b id="rpgPlace">Pulau Mochi</b><span id="rpgTime"></span><span id="rpgOn"></span></div>
    <div class="rpg-stats"><div class="rbar hp"><i id="rpgHp"></i><span id="rpgHpT"></span></div><div class="rbar fd"><i id="rpgFd"></i><span id="rpgFdT"></span></div></div>
    <div class="rpg-wrap"><canvas id="rpgCv"></canvas><div id="rpgToast" class="rpg-toast"></div><div id="rpgSay" class="rpg-say" hidden></div>
      <div id="rpgMini" class="vn-mini" hidden><div class="vm-face"><img id="vmImg" alt=""></div><div class="vm-b"><b id="vmName"></b><span id="vmText"></span></div></div>
      <div id="rpgVN" class="vn" hidden><div class="vn-char"><img id="vnImg" alt=""></div><div id="vnCh" class="vn-choices"></div><div class="vn-box"><div class="vn-name" id="vnName"></div><div class="vn-text" id="vnText"></div><span class="vn-next" id="vnNext" hidden>▼</span></div></div><div id="rpgPanel" class="rpg-panel" hidden></div></div>
    <div class="rpg-tools"><button type="button" class="btn" id="rpgBtnBag">Tas</button><button type="button" class="btn" id="rpgBtnCraft">Buat</button><button type="button" class="btn" id="rpgBtnEat">Makan</button><button type="button" class="btn" id="rpgBtnQ">Misi</button><button type="button" class="btn" id="rpgBtnMus">♪ Musik</button><button type="button" class="btn" id="rpgBtnSfx">Efek</button><small id="rpgEq"></small></div>
    <div class="rpg-pad"><div class="pad-j" id="rpgJoy" aria-label="Joystick"><div class="j-base"><div class="j-knob" id="rpgKnob"></div></div></div>
      <button type="button" class="pad-a" id="rpgA">A</button></div>
    <p class="hint">Gerak: geser joystick di layar (makin jauh makin cepat) atau panah / WASD. A / Spasi (tahan untuk menebang, menambang, menyerang): bicara, pakai bangunan, tebang pohon, tambang batu, mancing di air, serang hewan. Tas: I. Buat: C. Makan: F. Ketuk kotak dialog atau tekan A / Spasi untuk lanjut. Warga bertanda ! punya misi. Siang dan malam berganti tiap 10 menit.</p>
    <div class="rpg-chat"><div id="rpgLog" class="rpg-log"></div>
      <form id="rpgF" class="chat-send" autocomplete="off"><input id="rpgIn" maxlength="150" placeholder="Chat game…"><button class="btn">Kirim</button></form><p class="err" id="rpgErr" role="alert"></p></div></div>`;

  const W = M.w, H = M.h, solid = new Set(M.solid.split(''));
  M.stations = M.stations || [];
  M.npcs.forEach(n => { if (n.hx == null) { n.hx = n.x; n.hy = n.y; } n.x = n.hx; n.y = n.hy; n.vx = n.x; n.vy = n.y; n.dir = 0; n.ph = 0; n.busy = 0; n.nt = performance.now() + 800 + Math.random() * 3000; });
  const IT = RPG_IT;

  /* ---------- progres pemain ---------- */
  const lsKey = 'rpgsave_' + me.id;
  let sv = null;
  try {
    const a = me.data && me.data.t ? me.data : null; let b = null;
    try { b = JSON.parse(localStorage.getItem(lsKey) || 'null'); } catch (e) {}
    sv = (b && b.t && (!a || b.t > a.t)) ? b : a;
  } catch (e) {}
  const S = { hp: 100, mhp: 100, lapar: 100, inv: { apel: 3, serat: 2 }, eq: {}, placed: [], mati: 0, kill: 0, t: 0, q: { a: {}, d: {} } };
  if (sv && typeof sv === 'object') {
    const num = (v, lo, hi, d) => (typeof v === 'number' && isFinite(v)) ? Math.max(lo, Math.min(hi, v)) : d;
    S.hp = num(sv.hp, 1, 100, 100); S.lapar = num(sv.lapar, 0, 100, 100); S.mati = num(sv.mati, 0, 1e6, 0); S.kill = num(sv.kill, 0, 1e6, 0); S.t = num(sv.t, 0, 4e12, 0);
    if (sv.inv && typeof sv.inv === 'object') { S.inv = {}; for (const k in sv.inv) if (IT[k] && sv.inv[k] > 0) S.inv[k] = Math.min(99, Math.floor(sv.inv[k])); }
    if (sv.eq && typeof sv.eq === 'object') for (const s in RPG_SLOT) { const id = sv.eq[s]; if (IT[id] && (s === 'senjata' ? IT[id].w : IT[id].a && IT[id].a[0] === s)) S.eq[s] = id; }
    if (Array.isArray(sv.placed)) S.placed = sv.placed.filter(p => p && RPG_ST[p.t] && p.x >= 0 && p.y >= 0 && p.x < W && p.y < H).slice(0, 15).map(p => ({ x: p.x | 0, y: p.y | 0, t: p.t }));
    if (sv.q && typeof sv.q === 'object') {
      for (const id in (sv.q.a || {})) if (QBY[id] && sv.q.a[id] && typeof sv.q.a[id] === 'object') S.q.a[id] = { c: Math.max(0, Math.min(99, sv.q.a[id].c | 0)), r: sv.q.a[id].r ? 1 : 0 };
      for (const id in (sv.q.d || {})) if (QBY[id] && sv.q.d[id]) S.q.d[id] = 1;
    }
  }
  const cap = () => 20 + (S.eq.tas ? 10 : 0);
  const has = (id, n = 1) => (S.inv[id] || 0) >= n;
  function add(id, n) {
    if (n <= 0) return 0; const cur = S.inv[id] || 0;
    if (!cur && Object.keys(S.inv).length >= cap()) return 0;
    const k = Math.min(n, 99 - cur); if (k <= 0) return 0; S.inv[id] = cur + k; return k;
  }
  function take(id, n) { const c = S.inv[id] || 0; if (c < n) return false; if (c === n) delete S.inv[id]; else S.inv[id] = c - n; return true; }
  const atk = () => { const w = IT[S.eq.senjata]; return w ? w.w : [1, 1, 500]; };
  const def = () => Object.values(S.eq).reduce((a, id) => a + ((IT[id] && IT[id].a) ? IT[id].a[1] : 0), 0);
  const bestTool = kind => { let b = 0; for (const id in S.inv) { const t = IT[id].t; if (t && t[0] === kind && t[1] > b) b = t[1]; } return b; };
  let dirty = true, srvOk = true;
  const mark = () => { dirty = true; };
  function pack() { S.t = Date.now(); return { hp: Math.round(S.hp), lapar: Math.round(S.lapar), inv: S.inv, eq: S.eq, placed: S.placed, mati: S.mati, kill: S.kill, q: S.q, t: S.t }; }
  function saveLocal() { try { localStorage.setItem(lsKey, JSON.stringify(pack())); } catch (e) {} }
  async function saveSrv() {
    if (!srvOk) return;
    try { await gRpc('rpg_simpan', { p_data: pack() }); }
    catch (e) { if (/Could not find the function|PGRST202|404/.test(String(e && e.message || e))) { srvOk = false; toast('Simpan ke server belum aktif (jalankan rpg-v2-setup.sql). Progres tersimpan di perangkat ini.'); } }
  }
  function flush() { if (!dirty) return; dirty = false; saveLocal(); saveSrv(); }
  const saveTimer = setInterval(flush, 10000);
  const onHide = () => flush();
  window.addEventListener('pagehide', onHide);

  const tileAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 'w' : M.tiles[y][x];
  const npcAt = (x, y) => M.npcs.find(n => n.x === x && n.y === y);
  const signAt = (x, y) => M.signs.find(s => s.x === x && s.y === y);
  const stAt = (x, y) => M.stations.find(s => s.x === x && s.y === y) || S.placed.find(s => s.x === x && s.y === y);
  const depl = new Map(), hits = new Map(); // petak yang sudah ditebang/ditambang, kemajuan pukulan
  const ANIM = [];
  const animalAt = (x, y, self) => ANIM.find(a => a !== self && a.x === x && a.y === y);
  const solidAt = (x, y) => { const c = tileAt(x, y); if (!solid.has(c)) return false; if ((c === 't' || c === 'r') && depl.has(y * W + x)) return false; return true; };
  const walk = (x, y) => !solidAt(x, y) && !npcAt(x, y) && !stAt(x, y);
  const free = (x, y) => walk(x, y) && !animalAt(x, y);
  const inSafe = (x, y) => M.places.some(p => Math.hypot(p.x - x, p.y - y) <= 9);
  const DX = [0, -1, 1, 0], DY = [1, 0, 0, -1]; // 0 bawah, 1 kiri, 2 kanan, 3 atas
  const oreAt = (x, y) => { const h = hash(x, y, 77) % 100; return h < 14 ? 'c' : h < 26 ? 'i' : h < 30 ? 'g' : ''; };

  /* kanvas */
  const cv = $('#rpgCv'), ctx = cv.getContext('2d');
  const lc = document.createElement('canvas'), lg = lc.getContext('2d');
  let SC = 2, TS = 32;
  const root = $('.rpg-root');
  const isLand = () => window.innerWidth > window.innerHeight && window.innerHeight < 620; // HP horizontal
  function fit() {
    const land = isLand(); document.body.classList.toggle('rpg-land', land);
    if (land) { // mode horizontal: kanvas selebar layar, setinggi sisa layar
      cv.width = Math.max(300, Math.min(1100, window.innerWidth - 16));
      const top = cv.getBoundingClientRect().top + window.scrollY;
      cv.height = Math.round(Math.max(180, Math.min(window.innerHeight - top - 8, 620)));
    } else { // mode vertikal
      cv.width = Math.min(720, app.clientWidth || 360);
      cv.height = Math.round(Math.max(240, Math.min(window.innerHeight * 0.5, 440)));
    }
    SC = (cv.width < 520 || cv.height < 380) ? 2 : 3; TS = 16 * SC;
    ctx.imageSmoothingEnabled = false;
  }
  fit();
  const onRs = () => { fit(); setTimeout(fit, 300); };
  const hash = (x, y, k = 0) => { let h = (x * 374761393 + y * 668265263 + k * 2246822519) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return (h ^ (h >>> 16)) >>> 0; };

  /* sprite berkontur (satu gaya untuk karakter, hewan, batu, dan bijih) */
  const sprC = {};
  function outl(raw) {
    const o = document.createElement('canvas'); o.width = o.height = 18; const g = o.getContext('2d');
    const sh = document.createElement('canvas'); sh.width = sh.height = 18; const sg = sh.getContext('2d');
    sg.drawImage(raw, 1, 1); sg.globalCompositeOperation = 'source-in'; sg.fillStyle = '#2A2233'; sg.fillRect(0, 0, 18, 18);
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.drawImage(sh, dx, dy);
    g.drawImage(raw, 1, 1); return o;
  }
  function drawSpr(key, fn, args, sx, sy, flash) {
    let c = sprC[key];
    if (!c) {
      const raw = document.createElement('canvas'); raw.width = raw.height = 16; const old = SC; SC = 1;
      try { fn(raw.getContext('2d'), 0, 0, ...args); } finally { SC = old; }
      c = sprC[key] = outl(raw);
    }
    if (flash) {
      let f = sprC[key + '!'];
      if (!f) { f = document.createElement('canvas'); f.width = f.height = 18; const g = f.getContext('2d'); g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(255,60,60,.5)'; g.fillRect(0, 0, 18, 18); sprC[key + '!'] = f; }
      c = f;
    }
    ctx.drawImage(c, sx - SC, sy - SC, 18 * SC, 18 * SC);
  }
  const drawPerson = (seed, dir, step, sx, sy) => drawSpr('p' + (seed % 8) + '_' + ((seed >> 3) % 5) + '_' + dir + step, person, [seed, dir, step, false], sx, sy);
  const drawGirl = (dir, ph, sx, sy) => { const st = Math.floor(ph) % 2; drawSpr('g' + dir + st, girl, [dir, st], sx, sy); };
  const ROCK = { body: '#8A929E', hi: '#B9C0CA', lo: '#666D79', cr: '#4F5560' };
  function rockRaw(v, ore) {
    const raw = document.createElement('canvas'); raw.width = raw.height = 16; const g = raw.getContext('2d');
    const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    R(1, 13, 14, 2, 'rgba(0,0,0,.28)');
    [[5, 6], [3, 10], [2, 12], [2, 12], [1, 14], [1, 14], [1, 14], [1, 14], [2, 12], [3, 10], [5, 6]].forEach((r, i) => R(r[0], 2 + i, r[1], 1, ROCK.body));
    R(5, 2, 4, 1, ROCK.hi); R(3, 3, 5, 1, ROCK.hi); R(2, 4, 3, 2, ROCK.hi); R(2, 6, 2, 2, ROCK.hi);
    R(12, 6, 3, 4, ROCK.lo); R(10, 10, 4, 2, ROCK.lo); R(5, 12, 6, 1, ROCK.lo); R(13, 4, 1, 2, ROCK.lo);
    if (v % 2) { R(7, 5, 1, 2, ROCK.cr); R(8, 7, 1, 2, ROCK.cr); R(6, 9, 2, 1, ROCK.cr); } else { R(9, 4, 1, 2, ROCK.cr); R(8, 6, 1, 2, ROCK.cr); R(9, 8, 2, 1, ROCK.cr); }
    if (ore) {
      const oc = { c: ['#1B1B21', '#55555F'], i: ['#C9784A', '#F5C196'], g: ['#F4B400', '#FFF3A0'] }[ore];
      [[3, 6], [8, 3], [10, 7], [5, 9], [9, 10]].forEach(([x, y]) => { R(x, y, 3, 3, oc[0]); R(x, y, 2, 1, oc[1]); R(x, y, 1, 2, oc[1]); });
      if (ore === 'g') { R(8, 3, 1, 1, '#FFFFFF'); R(10, 7, 1, 1, '#FFFFFF'); }
    }
    return outl(raw);
  }
  function rubbleRaw(v) {
    const raw = document.createElement('canvas'); raw.width = raw.height = 16; const g = raw.getContext('2d');
    const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    R(2, 13, 12, 2, 'rgba(0,0,0,.25)');
    R(3, 9, 5, 4, ROCK.body); R(3, 9, 3, 1, ROCK.hi); R(6, 12, 2, 1, ROCK.lo);
    R(9, 7 + (v % 2), 4, 4, ROCK.body); R(9, 7 + (v % 2), 2, 1, ROCK.hi); R(11, 10 + (v % 2), 2, 1, ROCK.lo);
    R(8, 12, 4, 2, ROCK.lo); R(8, 12, 2, 1, ROCK.body);
    return outl(raw);
  }

  /* atlas petak (digambar sekali) */
  const atlas = {};
  function mk(ch, v, ore) {
    const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d');
    const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    const grass = () => { R(0, 0, 16, 16, '#5DB85A'); for (let i = 0; i < 6; i++) R(hash(i, v, 1) % 15, hash(i, v, 2) % 15, 1, 2, '#4FA64D'); };
    if (ch === 'g' || ch === 'f' || ch === 't' || ch === 'x') grass();
    if (ch === 'f') { const cs = ['#FF6B9D', '#FFD23F', '#FFFFFF', '#B28DFF']; for (let i = 0; i < 3; i++) { const x = 2 + hash(i, v, 3) % 11, y = 2 + hash(i, v, 4) % 11; R(x, y, 2, 2, cs[(i + v) % 4]); R(x, y + 2, 1, 1, '#2E7D32'); } }
    if (ch === 'w' || ch === 'b') { R(0, 0, 16, 16, '#3A7BD5'); for (let i = 0; i < 4; i++) R(hash(i, v, 5) % 12, hash(i, v, 6) % 14, 4, 1, '#6FA8F0'); }
    if (ch === 'b') { R(0, 2, 16, 12, '#A47148'); for (let y = 2; y < 14; y += 3) R(0, y, 16, 1, '#7A5230'); R(0, 2, 16, 1, '#C79A6B'); }
    if (ch === 's') { R(0, 0, 16, 16, '#E8D28F'); for (let i = 0; i < 6; i++) R(hash(i, v, 7) % 15, hash(i, v, 8) % 15, 1, 1, '#D2B96E'); }
    if (ch === 'p') { R(0, 0, 16, 16, '#C9A66B'); for (let i = 0; i < 7; i++) R(hash(i, v, 9) % 15, hash(i, v, 10) % 15, 2, 1, '#B58F55'); }
    if (ch === 't') { R(6, 9, 4, 7, '#6B4423'); R(1, 0, 14, 11, '#2E7D32'); R(3, 0, 10, 2, '#3E9B42'); R(2, 3, 4, 3, '#3E9B42'); R(9, 6, 5, 3, '#1F5E24'); }
    if (ch === 'r') { grass(); g.drawImage(rockRaw(v, ore), -1, -1); }
    if (ch === 'H') { R(0, 0, 16, 16, '#B5473A'); for (let y = 3; y < 16; y += 4) R(0, y, 16, 1, '#8C342A'); R(0, 0, 16, 1, '#D4685A'); }
    if (ch === 'h') { R(0, 0, 16, 16, '#EADFC2'); R(0, 0, 16, 2, '#8C6A3F'); R(0, 6, 16, 5, '#7BC4E8'); R(7, 6, 1, 5, '#8C6A3F'); }
    if (ch === 'd') { grass(); R(2, 0, 12, 16, '#EADFC2'); R(4, 0, 8, 16, '#6B3E1F'); R(10, 8, 1, 2, '#FFD23F'); }
    if (ch === 'x') { R(7, 6, 2, 10, '#6B4423'); R(2, 2, 12, 7, '#C79A6B'); R(2, 2, 12, 1, '#8C6A3F'); R(4, 4, 8, 1, '#6B4423'); R(4, 6, 6, 1, '#6B4423'); }
    if (ch === 'o') { R(0, 0, 16, 16, '#C9A66B'); R(1, 1, 14, 14, '#9AA3AD'); R(3, 3, 10, 10, '#6FC3F0'); R(6, 6, 4, 4, '#BFE8FA'); R(7, 2, 2, 5, '#E4F6FF'); }
    if (ch === 'T') { grass(); R(5, 9, 6, 5, '#6B4423'); R(5, 9, 6, 2, '#C79A6B'); R(6, 10, 4, 1, '#8C6A3F'); }
    if (ch === 'R') { grass(); g.drawImage(rubbleRaw(v), -1, -1); }
    return c;
  }
  const tileImg = (ch, x, y, ore) => { const v = hash(x, y) % 4, k = ch + (ore || '') + v; return atlas[k] || (atlas[k] = mk(ch, v, ore)); };

  /* karakter */
  const SHIRT = ['#E63946', '#2A9D4B', '#F4B400', '#2F6BFF', '#FF7A00', '#9B5DE5', '#00B8A9', '#F15BB5'];
  const HAIR = ['#2B1B10', '#6B3E1F', '#D9A441', '#1A1A2E', '#8C2F1B'];
  function person(g, sx, sy, seed, dir, step, tag) {
    const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(sx + x * SC, sy + y * SC, w * SC, h * SC); };
    const shirt = SHIRT[seed % 8], hair = HAIR[(seed >> 3) % 5], b = step ? 1 : 0;
    R(3, 14, 10, 2, 'rgba(0,0,0,.28)');
    R(5, 11 + b, 2, 3 - b, '#33334F'); R(9, 12 - b, 2, 3 + b, '#33334F');
    R(4, 6, 8, 6, shirt); R(3, 7, 1, 4, '#F2C9A0'); R(12, 7, 1, 4, '#F2C9A0');
    R(5, 0, 6, 7, '#F2C9A0'); R(5, 0, 6, dir === 3 ? 6 : 2, hair);
    if (dir === 0) { R(6, 4, 1, 1, '#222'); R(9, 4, 1, 1, '#222'); }
    if (dir === 1) { R(10, 3, 1, 3, hair); R(6, 4, 1, 1, '#222'); }
    if (dir === 2) { R(5, 3, 1, 3, hair); R(9, 4, 1, 1, '#222'); }
    if (tag) R(1, 0, 3, 3, '#FFD23F');
  }


  /* karakter khusus Owner: gadis anime pixel orisinal (rambut pink + sanggul, dress ungu) */
  function girl(g, sx, sy, dir, step) {
    const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(sx + x * SC, sy + y * SC, w * SC, h * SC); };
    const H1 = '#FFB3D1', H2 = '#F08CB4', SK = '#FFE0C8', EY = '#5B3FA0', DR = '#8E5BD9', DR2 = '#A67BEA', b = (Math.floor(step) % 2);
    R(3, 14, 10, 2, 'rgba(0,0,0,.28)');
    // kaki + sepatu
    R(5, 13, 2, 2 - b, '#FFFFFF'); R(5, 15 - b, 2, 1, EY);
    R(9, 13, 2, 1 + b, '#FFFFFF'); R(9, 14 + b, 2, 1, EY);
    // dress
    R(4, 9, 8, 3, DR); R(3, 12, 10, 1, DR2); R(3, 9, 1, 2, DR); R(12, 9, 1, 2, DR); R(3, 11, 1, 1, SK); R(12, 11, 1, 1, SK);
    R(7, 9, 2, 1, '#FFFFFF'); R(7, 10, 2, 1, '#FF7BAC');
    if (dir === 3) { // belakang: rambut menutup kepala + punggung
      R(6, 0, 4, 2, H1); R(4, 2, 8, 8, H1); R(4, 9, 8, 3, H1); R(5, 11, 6, 1, H2); R(10, 1, 2, 1, '#FFFFFF');
      R(5, 4, 1, 5, H2); R(10, 4, 1, 5, H2);
      return;
    }
    // sanggul + pita + jepit bintang emas
    R(6, 0, 4, 2, H1); R(7, 0, 1, 1, '#FFD6E7'); R(10, 1, 2, 1, '#FFFFFF'); R(11, 1, 1, 1, '#FF7BAC');
    R(4, 2, 8, 3, H1); R(5, 2, 3, 1, '#FFD6E7');
    if (dir === 0) {
      R(4, 4, 1, 6, H1); R(11, 4, 1, 6, H1); R(4, 8, 1, 2, H2); R(11, 8, 1, 2, H2);
      R(5, 4, 6, 1, H1); R(5, 5, 6, 4, SK); R(5, 5, 2, 1, H1); R(9, 5, 2, 1, H1); R(7, 5, 2, 1, H1);
      R(5, 6, 2, 2, EY); R(9, 6, 2, 2, EY); R(5, 6, 1, 1, '#FFFFFF'); R(9, 6, 1, 1, '#FFFFFF'); R(6, 7, 1, 1, '#9B7CE0'); R(10, 7, 1, 1, '#9B7CE0');
      R(5, 8, 1, 1, '#FF9EB5'); R(10, 8, 1, 1, '#FF9EB5'); R(7, 8, 2, 1, '#D96A7B');
      R(4, 3, 1, 1, '#FFD23F');
    } else {
      const L = dir === 1; // menghadap kiri: wajah di kiri, rambut panjang di kanan (belakang)
      R(L ? 9 : 4, 4, 3, 7, H1); R(L ? 10 : 4, 8, 2, 3, H2);
      R(L ? 4 : 6, 4, 6, 1, H1); R(L ? 5 : 6, 5, 5, 4, SK); R(L ? 5 : 6, 5, 3, 1, H1);
      const ex = L ? 5 : 9;
      R(ex, 6, 2, 2, EY); R(ex, 6, 1, 1, '#FFFFFF'); R(L ? 6 : 10, 7, 1, 1, '#9B7CE0'); R(L ? 5 : 10, 8, 1, 1, '#FF9EB5'); R(L ? 6 : 9, 8, 1, 1, '#D96A7B');
      R(L ? 4 : 11, 3, 1, 1, '#FFD23F');
    }
  }

  /* sprite hewan + bangunan */
  function animalSprite(g, sx, sy, k, fx, step, flash) {
    const R = (x, y, w, h, col) => { const X = fx ? x : 16 - x - w; g.fillStyle = col; g.fillRect(sx + X * SC, sy + y * SC, w * SC, h * SC); };
    const s = step ? 1 : 0;
    R(2, 14, 12, 2, 'rgba(0,0,0,.25)');
    if (k === 'kelinci') {
      R(3, 8, 8, 5, '#F1ECE2'); R(4, 12, 6, 1, '#D9D2C4'); R(10, 6, 4, 4, '#F1ECE2'); R(10, 2, 2, 5, '#F1ECE2'); R(12, 3, 2, 4, '#F1ECE2'); R(11, 3, 1, 3, '#F4A6B8');
      R(12, 7, 1, 1, '#222'); R(14, 8, 1, 1, '#F4A6B8'); R(1, 9, 3, 3, '#FFFFFF'); R(9, 13, 2, 1 + s, '#D9D2C4'); R(4, 13, 3, 2 - s, '#D9D2C4');
    } else if (k === 'rusa') {
      R(3, 6, 9, 5, '#B87A4B'); R(4, 10, 7, 1, '#EAD9B8'); R(11, 3, 2, 5, '#B87A4B'); R(12, 2, 3, 3, '#B87A4B'); R(14, 4, 1, 1, '#5A3A22'); R(13, 3, 1, 1, '#222');
      R(12, 0, 1, 2, '#EAD9B8'); R(14, 0, 1, 2, '#EAD9B8'); R(13, 1, 1, 1, '#EAD9B8'); R(2, 6, 1, 2, '#FFFFFF'); R(5, 7, 1, 1, '#EAD9B8'); R(8, 8, 1, 1, '#EAD9B8');
      R(4, 11, 1, 4 - s, '#8C5A32'); R(6, 11, 1, 3 + s, '#8C5A32'); R(9, 11, 1, 4 - s, '#8C5A32'); R(11, 11, 1, 3 + s, '#8C5A32');
    } else if (k === 'babi') {
      R(2, 7, 10, 6, '#6E4E3A'); R(3, 6, 8, 1, '#4E3526'); R(11, 8, 4, 5, '#7E5A44'); R(14, 9, 2, 3, '#E8A0A0'); R(13, 12, 1, 1, '#FFFFFF'); R(12, 9, 1, 1, '#222');
      R(11, 7, 2, 2, '#4E3526'); R(3, 13, 2, 2 - s, '#4E3526'); R(9, 13, 2, 1 + s, '#4E3526'); R(1, 8, 1, 2, '#4E3526'); R(4, 11, 6, 1, '#5A402F');
    } else {
      R(2, 7, 9, 5, '#6B7280'); R(4, 11, 6, 1, '#A5ADB9'); R(10, 5, 5, 4, '#7B8391'); R(10, 3, 2, 2, '#6B7280'); R(13, 3, 2, 2, '#6B7280');
      R(14, 7, 2, 2, '#4B5563'); R(15, 7, 1, 1, '#111111'); R(12, 6, 1, 1, '#FF3B3B'); R(14, 9, 1, 1, '#FFFFFF'); R(0, 5, 3, 3, '#6B7280'); R(0, 5, 1, 1, '#A5ADB9');
      R(3, 12, 2, 3 - s, '#4B5563'); R(6, 12, 1, 2 + s, '#4B5563'); R(8, 12, 1, 3 - s, '#4B5563'); R(10, 12, 2, 2 + s, '#4B5563');
    }
  }
  function stationSprite(g, sx, sy, t, now) {
    const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(sx + x * SC, sy + y * SC, w * SC, h * SC); };
    R(1, 14, 14, 2, 'rgba(0,0,0,.25)');
    if (t === 'meja') {
      R(1, 6, 14, 3, '#A47148'); R(1, 6, 14, 1, '#C79A6B'); R(2, 9, 2, 6, '#6B4423'); R(12, 9, 2, 6, '#6B4423'); R(4, 4, 3, 2, '#9AA0AA'); R(7, 5, 5, 1, '#6B4423');
    } else if (t === 'api') {
      const f = Math.floor(now / 120) % 3;
      R(1, 11, 2, 3, '#7C828C'); R(13, 11, 2, 3, '#7C828C'); R(3, 12, 10, 2, '#6B4423'); R(2, 13, 12, 1, '#4A2E16');
      R(6, 6 + f % 2, 4, 6 - f % 2, '#FF7A00'); R(7, 4 + f, 2, 6, '#FFD23F'); R(7, 8, 2, 3, '#FFF3A0');
    } else {
      R(1, 3, 14, 12, '#7C828C'); R(1, 3, 14, 2, '#9AA0AA'); R(4, 8, 8, 6, '#2B2B33'); R(5, 10, 6, 3, '#FF7A00'); R(6, 11, 4, 1, '#FFD23F'); R(10, 0, 3, 4, '#6B6F78');
    }
  }

  /* pemain */
  const meP = { id: me.id, nama: me.nama, role: me.role, pv: me.pv };
  const spawn = (me.x != null && free(me.x, me.y)) ? [me.x, me.y] : M.spawn;
  const P = { tx: spawn[0], ty: spawn[1], vx: spawn[0], vy: spawn[1], dir: me.arah != null ? me.arah : 0, ph: 0 };
  const others = new Map(); // id -> {tx,ty,vx,vy,dir,nama,role,pv}
  const bubbles = new Map(); // uid -> {t, until}
  const imgs = {};
  const fx = [], slash = [];
  let held = [], after = 0, stopped = false, raf = 0, last = performance.now(), place = '', sayTO = 0;
  let DN = rpgDay(), fish = null, gcd = 0, acd = 0, flashRed = 0, lastSpawn = 0, hudAcc = 0, lapWarn = false, aT = 0, lastNight = rpgDay().night, stepN = 0, spdMul = 1, joyDir = null;

  /* ---------- notifikasi ---------- */
  function toast(text, cls) {
    const box = $('#rpgToast'); if (!box) return;
    const el = document.createElement('div'); el.textContent = text; if (cls) el.className = cls; box.appendChild(el);
    while (box.children.length > 4) box.removeChild(box.firstChild);
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 3200);
  }
  function gain(list) {
    const ok = [], lost = [];
    for (const [id, n] of list) { if (n <= 0) continue; const k = add(id, n); if (k) ok.push(`+${k} ${IT[id].n}`); if (k < n) lost.push(IT[id].n); }
    if (ok.length) { toast(ok.join(', ')); RpgAudio.sfx('get'); }
    if (lost.length) toast('Tas penuh! ' + lost.join(', ') + ' terbuang.', 'hot');
    mark();
  }

  /* ---------- darah, lapar, mati ---------- */
  function hurt(d) {
    const r = Math.max(1, Math.round(d - def() * 0.7)); S.hp -= r; flashRed = performance.now() + 250; RpgAudio.sfx('hurt'); mini('hurt');
    fx.push({ x: P.vx, y: P.vy, t: '-' + r, c: '#FF5A5A', until: performance.now() + 900 }); mark();
    if (S.hp <= 0) die();
  }
  function die() {
    S.mati++; fish = null; RpgAudio.sfx('die'); mini('die', true);
    for (const id of Object.keys(S.inv)) { const i = IT[id]; if (i.t || i.w || i.a || i.p) continue; const keep = Math.floor(S.inv[id] / 2); if (keep) S.inv[id] = keep; else delete S.inv[id]; }
    P.tx = P.vx = M.spawn[0]; P.ty = P.vy = M.spawn[1]; P.dir = 0; held = [];
    S.hp = 50; S.lapar = Math.max(S.lapar, 50);
    for (let i = ANIM.length - 1; i >= 0; i--) if (Math.hypot(ANIM[i].x - P.tx, ANIM[i].y - P.ty) < 14) ANIM.splice(i, 1);
    toast('Kamu pingsan dan terbangun di Kota Mochi. Separuh bahan hilang.', 'hot'); mark(); flush();
  }
  function survival(dt) {
    S.lapar = Math.max(0, S.lapar - dt * 100 / 1500); // 25 menit dari penuh sampai kosong
    if (S.lapar <= 0) { S.hp -= dt * 0.4; if (S.hp <= 0) die(); }
    else if (S.lapar >= 40 && S.hp < S.mhp) S.hp = Math.min(S.mhp, S.hp + dt * (S.lapar >= 70 ? 0.6 : 0.25));
    if (S.lapar < 20 && !lapWarn) { lapWarn = true; toast('Kamu lapar! Makan sesuatu.', 'hot'); mini('hungry', true); }
    if (S.lapar >= 30) lapWarn = false;
  }
  function eat(id) {
    const i = IT[id]; if (!i || !i.f || !take(id, 1)) return;
    S.lapar = Math.min(100, S.lapar + i.f[0]); S.hp = Math.max(1, Math.min(S.mhp, S.hp + i.f[1])); mark(); RpgAudio.sfx('eat'); mini('eat');
    toast(`Makan ${i.n}: +${i.f[0]} lapar` + (i.f[1] > 0 ? `, +${i.f[1]} darah` : i.f[1] < 0 ? `, ${i.f[1]} darah` : ''));
  }
  function eatBest() {
    const foods = Object.keys(S.inv).filter(id => IT[id].f);
    if (!foods.length) { toast('Tidak ada makanan di tas.'); return; }
    const def2 = 100 - S.lapar, safe = foods.filter(id => IT[id].f[1] >= 0);
    const pool = (safe.length ? safe : foods).sort((a, b) => IT[a].f[0] - IT[b].f[0]);
    eat(pool.find(id => IT[id].f[0] >= def2 - 5) || pool[pool.length - 1]);
  }

  /* ---------- mengambil sumber daya ---------- */
  function hitTile(k, x, y, dmg, max, now) {
    let h = hits.get(k); if (!h || now - h.t > 4000) h = { n: 0, t: now, max };
    h.n += dmg; h.t = now; hits.set(k, h);
    if (h.n < max) return false; hits.delete(k); return true;
  }
  function chop(x, y, k, now) {
    const tier = bestTool('axe');
    RpgAudio.sfx('chop'); if (!hitTile(k, x, y, RPG_AXE[tier], 6, now)) return; RpgAudio.sfx('break'); mini('chop');
    depl.set(k, { k: 't', until: now + 180000 + Math.random() * 60000 });
    const l = [['kayu', 2 + tier + (Math.random() < 0.5 ? 1 : 0)]];
    if (Math.random() < 0.4) l.push(['serat', 1 + (Math.random() < 0.4 ? 1 : 0)]);
    if (Math.random() < 0.3) l.push(['apel', 1]);
    gain(l);
  }
  function mine(x, y, k, now) {
    const tier = bestTool('pick');
    if (!tier) { toast('Batunya keras. Butuh Beliung (menu Buat).'); RpgAudio.sfx('no'); return; }
    const o = oreAt(x, y), O = o ? RPG_ORE[o] : null;
    if (O && tier < O.t) { toast('Bijih ini butuh ' + O.need + '.'); RpgAudio.sfx('no'); return; }
    RpgAudio.sfx('mine'); if (!hitTile(k, x, y, RPG_PICK[tier], O ? O.hp : 8, now)) return; RpgAudio.sfx('break'); mini(O ? 'ore' : 'mine');
    depl.set(k, { k: 'r', until: now + 300000 + Math.random() * 60000 });
    const l = [];
    if (!O) l.push(['batu', 1 + (Math.random() < 0.5 ? 1 : 0)]);
    else { l.push([O.id, 1 + (o !== 'g' && Math.random() < 0.5 ? 1 : 0)]); l.push(['batu', 1]); }
    gain(l);
  }
  function pickFlower(x, y, k, now) {
    depl.set(k, { k: 'f', until: now + 90000 }); RpgAudio.sfx('flower'); mini('flower'); gain([['serat', 1 + (Math.random() < 0.5 ? 1 : 0)]]);
  }
  function cast(x, y, now) {
    if (!has('pancing')) { toast('Butuh Pancing. Buat di menu Buat (kayu 3 + serat 3).'); return; }
    fish = { s: 'wait', t: now + 2200 + Math.random() * 4200, tx: x, ty: y, px: P.tx, py: P.ty, dir: P.dir };
    toast('Melempar kail... tunggu ikan menggigit.'); RpgAudio.sfx('cast'); mini('water');
  }
  function fishAct(now) {
    if (fish.s !== 'bite') { fish = null; toast('Kail ditarik, belum ada ikan.'); return; }
    fish = null; const r = Math.random();
    RpgAudio.sfx('splash');
    if (r < 0.07) { gain([['sandal', 1]]); toast('Dapat ikan besar! ...eh, cuma sandal.'); mini('sandal', true); }
    else { gain([[r < 0.32 ? 'ikanbesar' : 'ikan', 1]]); mini('fish'); }
  }
  function fishCheck(now) {
    if (!fish) return;
    if (P.tx !== fish.px || P.ty !== fish.py || P.dir !== fish.dir || panelOpen()) { fish = null; return; }
    if (fish.s === 'wait' && now >= fish.t) { fish.s = 'bite'; fish.t = now + 1400; toast('Ikan menggigit! Tekan A!', 'hot'); RpgAudio.sfx('bite'); }
    else if (fish.s === 'bite' && now >= fish.t) { fish = null; toast('Ikan lolos...'); }
  }
  function regrow(now) {
    for (const [k, d] of depl) {
      if (now < d.until) continue;
      const x = k % W, y = (k / W) | 0;
      if ((P.tx === x && P.ty === y) || animalAt(x, y)) d.until = now + 5000; else depl.delete(k);
    }
  }

  /* ---------- hewan ---------- */
  function newAnimal(k, x, y) { ANIM.push({ k, x, y, vx: x, vy: y, hp: RPG_ANI[k].hp, fx: Math.random() < 0.5 ? 0 : 1, ph: 0, nt: 0, cd: 0, agro: 0, flash: 0 }); }
  function spawnTick() {
    const dn = DN;
    for (let i = ANIM.length - 1; i >= 0; i--) {
      const a = ANIM[i], d = Math.hypot(a.x - P.tx, a.y - P.ty);
      if (d > 38 || (a.k === 'serigala' && dn.dark < 0.1 && d > 8)) ANIM.splice(i, 1);
    }
    const tryAt = (k, lo, hi) => {
      for (let n = 0; n < 14; n++) {
        const an = Math.random() * 6.283, r = lo + Math.random() * (hi - lo), x = Math.round(P.tx + Math.cos(an) * r), y = Math.round(P.ty + Math.sin(an) * r);
        const c = tileAt(x, y); if (c !== 'g' && c !== 'f') continue;
        if (inSafe(x, y) || !free(x, y) || depl.has(y * W + x)) continue;
        newAnimal(k, x, y); return true;
      }
      return false;
    };
    const pasif = ANIM.filter(a => a.k !== 'serigala' && Math.hypot(a.x - P.tx, a.y - P.ty) <= 30).length;
    if (pasif < 9) { const r = Math.random(); tryAt(r < 0.4 ? 'kelinci' : r < 0.75 ? 'rusa' : 'babi', 9, 20); }
    if (dn.dark > 0.6 && ANIM.filter(a => a.k === 'serigala').length < 3 && Math.random() < 0.5) { if (tryAt('serigala', 11, 18)) RpgAudio.sfx('howl'); }
  }
  function stepTo(a, x, y) {
    if (!walk(x, y) || animalAt(x, y, a) || (x === P.tx && y === P.ty) || inSafe(x, y)) return false;
    const c = tileAt(x, y); if (c !== 'g' && c !== 'f' && c !== 's') return false;
    if (x !== a.x) a.fx = x > a.x ? 1 : 0;
    a.x = x; a.y = y; return true;
  }
  function think(a, now) {
    const T = RPG_ANI[a.k], dx = P.tx - a.x, dy = P.ty - a.y, d = Math.abs(dx) + Math.abs(dy);
    let mode = 'wander';
    if (T.hostile && d <= 9) mode = 'chase';
    else if (now < a.agro) mode = T.flee ? 'flee' : 'chase';
    else if (T.flee && d <= 3) mode = 'flee';
    if (mode === 'chase') {
      if (d === 1) { if (now >= a.cd) { a.cd = now + 1200; a.fx = dx > 0 ? 1 : 0; hurt(T.dmg); } a.nt = now + 150; return; }
      const dirs = Math.abs(dx) > Math.abs(dy) ? [[Math.sign(dx), 0], [0, Math.sign(dy)], [0, -Math.sign(dy)]] : [[0, Math.sign(dy)], [Math.sign(dx), 0], [-Math.sign(dx), 0]];
      for (const [sx, sy] of dirs) if ((sx || sy) && stepTo(a, a.x + sx, a.y + sy)) break;
      a.nt = now; return;
    }
    if (mode === 'flee') {
      const dirs = Math.abs(dx) > Math.abs(dy) ? [[-Math.sign(dx), 0], [0, -Math.sign(dy) || 1], [0, Math.sign(dy) || -1]] : [[0, -Math.sign(dy)], [-Math.sign(dx) || 1, 0], [Math.sign(dx) || -1, 0]];
      for (const [sx, sy] of dirs) if ((sx || sy) && stepTo(a, a.x + sx, a.y + sy)) break;
      a.nt = now; return;
    }
    if (Math.random() < 0.55) { const dd = (Math.random() * 4) | 0; stepTo(a, a.x + DX[dd], a.y + DY[dd]); }
    a.nt = now + 500 + Math.random() * 1500;
  }
  function animals(dt, now) {
    for (const a of ANIM) {
      const sp = RPG_ANI[a.k].spd * dt, mv = (p, q) => Math.abs(q - p) <= sp ? q : p + Math.sign(q - p) * sp;
      const moving = a.vx !== a.x || a.vy !== a.y;
      a.vx = mv(a.vx, a.x); a.vy = mv(a.vy, a.y); a.ph += moving ? dt * 9 : 0;
      if (!moving && now >= a.nt) think(a, now);
    }
  }
  function targetAnimal() {
    const range = atk()[1];
    for (let r = 1; r <= range; r++) {
      const x = P.tx + DX[P.dir] * r, y = P.ty + DY[P.dir] * r;
      const e = animalAt(x, y); if (e) return e; if (solidAt(x, y)) break;
    }
    for (let d = 0; d < 4; d++) { const e = animalAt(P.tx + DX[d], P.ty + DY[d]); if (e) { P.dir = d; return e; } }
    return null;
  }
  function attack(e, now) {
    if (now < acd) return;
    const w = atk(); acd = now + w[2];
    slash.push({ x: e.x, y: e.y, until: now + 160 }); RpgAudio.sfx('slash');
    e.hp -= w[0]; e.flash = now + 160; e.agro = now + 7000;
    fx.push({ x: e.vx, y: e.vy, t: '-' + w[0], c: '#FFFFFF', until: now + 800 });
    if (e.hp > 0) return;
    ANIM.splice(ANIM.indexOf(e), 1); S.kill++;
    const T = RPG_ANI[e.k], l = [];
    for (const [id, lo, hi] of T.drop) l.push([id, lo + ((Math.random() * (hi - lo + 1)) | 0)]);
    toast(T.n + ' dikalahkan.'); RpgAudio.sfx('kill'); mini('kill'); gain(l);
    for (const id in S.q.a) {
      const Q = QBY[id]; if (!Q || Q.need[0] !== 'kill' || Q.need[1] !== e.k) continue;
      const qa = S.q.a[id]; if ((qa.c || 0) >= Q.need[2]) continue;
      qa.c = (qa.c || 0) + 1; toast(`Misi ${Q.title}: ${qa.c}/${Q.need[2]}`); if (qa.c >= Q.need[2]) RpgAudio.sfx('quest');
    }
  }

  /* ---------- siang dan malam ---------- */
  function lighting(camX, camY, now) {
    const dk = DN.dark; if (dk < 0.02) return;
    if (lc.width !== cv.width || lc.height !== cv.height) { lc.width = cv.width; lc.height = cv.height; }
    const g = lg; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, lc.width, lc.height);
    g.fillStyle = `rgba(6,10,38,${(0.8 * dk).toFixed(3)})`; g.fillRect(0, 0, lc.width, lc.height);
    g.globalCompositeOperation = 'destination-out';
    const hole = (cx, cy, r) => {
      const gr = g.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(cx - r, cy - r, r * 2, r * 2);
    };
    hole(P.vx * TS + TS / 2 - camX, P.vy * TS + TS / 2 - camY, TS * (S.inv.obor ? 7.5 : 4.5));
    const lit = s => { if (s.t === 'meja') return; const cx = s.x * TS + TS / 2 - camX, cy = s.y * TS + TS / 2 - camY; if (cx < -TS * 6 || cy < -TS * 6 || cx > lc.width + TS * 6 || cy > lc.height + TS * 6) return; hole(cx, cy, TS * 4.5 * (1 + 0.04 * Math.sin(now / 90 + s.x))); };
    M.stations.forEach(lit); S.placed.forEach(lit);
    ctx.drawImage(lc, 0, 0);
  }

  /* ---------- panel tas / buat / masak ---------- */
  const pn = $('#rpgPanel');
  let panelTab = 'tas', panelSt = null;
  const panelOpen = () => !pn.hidden;
  function closePanel() { if (!pn.hidden) RpgAudio.sfx('close'); pn.hidden = true; panelSt = null; root.classList.remove('pn-open'); }
  function openPanel(tab, st) { if (V.on) return; RpgAudio.sfx('ui'); panelTab = tab; panelSt = st || null; pn.hidden = false; root.classList.add('pn-open'); held = []; if (fish) fish = null; drawPanel(); }
  const dot = id => `<span class="pn-dot" style="background:${IT[id].c}"></span>`;
  function nearSt(t) {
    const ok = s => (t === 'api' ? (s.t === 'api' || s.t === 'tungku') : s.t === t) && Math.max(Math.abs(s.x - P.tx), Math.abs(s.y - P.ty)) <= 2;
    return M.stations.some(ok) || S.placed.some(ok);
  }
  function drawPanel() {
    const tabs = [['tas', 'Tas'], ['buat', 'Buat'], ['masak', 'Masak'], ['misi', 'Misi']];
    let h = `<div class="pn-head"><div class="pn-tabs">${tabs.map(([k, n]) => `<button type="button" data-a="tab" data-t="${k}" class="${panelTab === k ? 'on' : ''}">${n}</button>`).join('')}</div><button type="button" class="pn-x" data-a="close" aria-label="Tutup">×</button></div><div class="pn-body">`;
    if (panelSt) {
      const fixed = M.stations.includes(panelSt);
      h += `<div class="pn-st"><b>${RPG_ST[panelSt.t]}</b>${fixed ? '' : ' <button type="button" data-a="bongkar">Bongkar</button>'}</div>`;
    }
    if (panelTab === 'tas') {
      const n = Object.keys(S.inv).length, w = atk();
      h += `<p class="pn-sum">Serangan ${w[0]}${w[1] > 1 ? ' (jarak 2)' : ''} · Pertahanan ${def()} · Tas ${n}/${cap()} · Hewan diburu ${S.kill} · Pingsan ${S.mati}</p><div class="pn-sec"><b>Dipakai</b>`;
      for (const s in RPG_SLOT) { const id = S.eq[s]; h += `<div class="pn-row"><span class="pn-k">${RPG_SLOT[s]}</span><span class="pn-v">${id ? dot(id) + esc(IT[id].n) + ' <small>' + esc(rpgDesc(id)) + '</small>' : '<i>kosong</i>'}</span>${id ? `<button type="button" data-a="lepas" data-s="${s}">Lepas</button>` : ''}</div>`; }
      h += '</div><div class="pn-sec"><b>Isi tas</b>';
      const ids = Object.keys(S.inv);
      if (!ids.length) h += '<p class="pn-empty">Tas kosong.</p>';
      for (const id of ids) {
        const i = IT[id]; let btn = '';
        if (i.f) btn = `<button type="button" data-a="makan" data-i="${id}">Makan</button>`;
        else if (i.w || i.a) btn = `<button type="button" data-a="pasang" data-i="${id}">Pasang</button>`;
        else if (i.p) btn = `<button type="button" data-a="taruh" data-i="${id}">Letakkan</button>`;
        h += `<div class="pn-row"><span class="pn-k">${dot(id)}${esc(i.n)} <b>x${S.inv[id]}</b></span><span class="pn-v"><small>${esc(rpgDesc(id))}</small></span>${btn}</div>`;
      }
      h += '</div>';
    } else if (panelTab === 'misi') {
      const act = Object.keys(S.q.a).map(id => QBY[id]).filter(Boolean);
      h += `<p class="pn-sum">Misi aktif ${act.length} · Selesai ${Object.keys(S.q.d).length}/${Object.keys(RPG_Q).length}</p>`;
      if (!act.length) h += '<p class="pn-empty">Belum ada misi aktif. Ajak bicara warga yang bertanda <b>!</b> di atas kepalanya.</p>';
      for (const Q of act) h += `<div class="pn-row"><span class="pn-k"><b>${esc(Q.title)}</b><br><small>dari ${esc(Q.giver)}</small></span><span class="pn-v">${esc(qText(Q))} <b class="${qReady(Q) ? 'ok' : ''}">${qProg(Q)}/${qGoal(Q)}</b><br><small>Hadiah: ${esc(rewardTxt(Q))}</small></span></div>`;
      const dn = Object.keys(S.q.d).map(id => QBY[id]).filter(Boolean);
      if (dn.length) h += '<div class="pn-grp">Selesai</div>' + dn.map(Q => `<div class="pn-row"><span class="pn-k">${esc(Q.title)}</span><span class="pn-v"><small>${esc(Q.giver)}</small></span></div>`).join('');
    } else {
      const cat = panelTab; let grp = '';
      RPG_REC.forEach((r, idx) => {
        if (r[0] !== cat) return;
        if (r[1] !== grp) { grp = r[1]; h += `<div class="pn-grp">${grp}</div>`; }
        const need = Object.entries(r[4]).map(([id, n]) => `<span class="${(S.inv[id] || 0) >= n ? 'ok' : 'no'}">${IT[id].n} ${S.inv[id] || 0}/${n}</span>`).join(', ');
        const okRes = Object.entries(r[4]).every(([id, n]) => (S.inv[id] || 0) >= n), okSt = !r[5] || nearSt(r[5]);
        const stTxt = r[5] && !okSt ? `<small class="no">Perlu ${RPG_ST[r[5]]}${r[5] === 'api' ? ' atau Tungku' : ''} dekatmu</small>` : '';
        h += `<div class="pn-row"><span class="pn-k">${dot(r[2])}${esc(IT[r[2]].n)}${r[3] > 1 ? ' x' + r[3] : ''}<br><small>${esc(rpgDesc(r[2]))}</small></span><span class="pn-v">${need}<br>${stTxt}</span><button type="button" data-a="buat" data-i="${idx}" ${okRes && okSt ? '' : 'disabled'}>${cat === 'masak' ? 'Masak' : 'Buat'}</button></div>`;
      });
      if (cat === 'masak') h += '<p class="pn-empty">Berdiri dekat Api Unggun atau Tungku. Meleburkan bijih butuh Tungku dan Batu Bara.</p>';
    }
    const sc = pn.scrollTop; pn.innerHTML = h + '</div>'; pn.scrollTop = sc;
  }
  function craft(idx) {
    const r = RPG_REC[idx]; if (!r) return;
    if (r[5] && !nearSt(r[5])) { toast('Perlu ' + RPG_ST[r[5]] + ' di dekatmu.'); return; }
    if (!Object.entries(r[4]).every(([id, n]) => has(id, n))) { toast('Bahan kurang.'); return; }
    const bak = JSON.stringify(S.inv);
    for (const [id, n] of Object.entries(r[4])) take(id, n);
    if (add(r[2], r[3]) < r[3]) { S.inv = JSON.parse(bak); toast('Tas penuh!', 'hot'); return; }
    toast((r[0] === 'masak' ? 'Jadi: ' : 'Dibuat: ') + IT[r[2]].n); mark(); RpgAudio.sfx('craft');
  }
  function pasang(id) {
    const i = IT[id], slot = i.w ? 'senjata' : i.a ? i.a[0] : null; if (!slot || !take(id, 1)) return;
    const old = S.eq[slot]; S.eq[slot] = id;
    if (old && !add(old, 1)) { S.eq[slot] = old; add(id, 1); toast('Tas penuh!', 'hot'); return; }
    toast('Dipasang: ' + i.n); mark();
  }
  function lepas(slot) {
    const id = S.eq[slot]; if (!id) return;
    if (slot === 'tas' && Object.keys(S.inv).length > 20) { toast('Kosongkan tas dulu sebelum melepas Tas Kulit.', 'hot'); return; }
    if (!add(id, 1)) { toast('Tas penuh!', 'hot'); return; }
    delete S.eq[slot]; mark();
  }
  function taruh(id) {
    const x = P.tx + DX[P.dir], y = P.ty + DY[P.dir], c = tileAt(x, y);
    if (S.placed.length >= 15) { toast('Terlalu banyak bangunan (maks 15). Bongkar satu dulu.', 'hot'); return; }
    if (!'gfps'.includes(c) || !free(x, y) || signAt(x, y) || (x === P.tx && y === P.ty)) { toast('Tidak bisa diletakkan di depanmu.'); return; }
    if (!take(id, 1)) return;
    S.placed.push({ x, y, t: id }); toast(IT[id].n + ' diletakkan.'); mark(); closePanel();
  }
  function bongkar() {
    const i = S.placed.indexOf(panelSt); if (i < 0) return;
    if (!add(panelSt.t, 1)) { toast('Tas penuh!', 'hot'); return; }
    S.placed.splice(i, 1); toast('Dibongkar.'); mark(); closePanel();
  }
  pn.onclick = e => {
    const b = e.target.closest('button[data-a]'); if (!b || b.disabled) return;
    const a = b.dataset.a;
    if (a === 'close') { closePanel(); return; }
    if (a === 'tab') panelTab = b.dataset.t;
    else if (a === 'makan') eat(b.dataset.i);
    else if (a === 'pasang') pasang(b.dataset.i);
    else if (a === 'lepas') lepas(b.dataset.s);
    else if (a === 'taruh') { taruh(b.dataset.i); hud(); if (pn.hidden) return; }
    else if (a === 'buat') craft(+b.dataset.i);
    else if (a === 'bongkar') { bongkar(); hud(); if (pn.hidden) return; }
    drawPanel(); hud();
  };
  function hud() {
    const hp = $('#rpgHp'); if (!hp) return;
    hp.style.width = Math.max(0, S.hp / S.mhp * 100) + '%'; $('#rpgHpT').textContent = `Darah ${Math.ceil(S.hp)}/${S.mhp}`;
    $('#rpgFd').style.width = S.lapar + '%'; $('#rpgFdT').textContent = `Lapar ${Math.ceil(S.lapar)}/100 (kenyang)`;
    const mm = String(Math.floor(DN.rem / 60)).padStart(2, '0'), ss = String(DN.rem % 60).padStart(2, '0');
    $('#rpgTime').textContent = (DN.night ? '☾ Malam' : '☀ Siang') + ` · ${DN.night ? 'siang' : 'malam'} ${mm}:${ss}`;
    const w = atk(); $('#rpgEq').textContent = `${S.eq.senjata ? IT[S.eq.senjata].n : 'Tangan kosong'} (${w[0]}) · Pertahanan ${def()}`;
  }

  /* kontrol */
  const dirKey = { ArrowDown: 0, s: 0, S: 0, ArrowLeft: 1, a: 1, A: 1, ArrowRight: 2, d: 2, D: 2, ArrowUp: 3, w: 3, W: 3 };
  const toggleBag = tab => { if (panelOpen() && panelTab === tab && !panelSt) closePanel(); else openPanel(tab); };
  const kd = e => {
    if (/INPUT|TEXTAREA|SELECT/.test((e.target.tagName || ''))) return;
    if (V.on) { if (e.key === ' ' || e.key === 'Enter' || e.key === 'e' || e.key === 'E') { e.preventDefault(); if (!e.repeat) vnAdvance(); } else if (e.key === 'Escape') vnClose(); return; }
    if (e.key === 'Escape') { closePanel(); return; }
    if (e.key === 'i' || e.key === 'I') { e.preventDefault(); toggleBag('tas'); return; }
    if (e.key === 'c' || e.key === 'C') { e.preventDefault(); toggleBag('buat'); return; }
    if (e.key === 'f' || e.key === 'F') { e.preventDefault(); eatBest(); hud(); return; }
    if (panelOpen()) return;
    if (e.key in dirKey) { e.preventDefault(); spdMul = 1; const d = dirKey[e.key]; if (!held.includes(d)) held.push(d); }
    else if (e.key === ' ' || e.key === 'Enter' || e.key === 'e' || e.key === 'E') { e.preventDefault(); act(e.repeat); }
  };
  const ku = e => { if (e.key in dirKey) held = held.filter(d => d !== dirKey[e.key]); };
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
  /* joystick analog: geser untuk jalan, makin jauh makin cepat; menyusur dinding otomatis */
  const joy = $('#rpgJoy'), knob = $('#rpgKnob'); let joyId = null;
  function joyMove(e) {
    const r = joy.getBoundingClientRect(), R = r.width / 2, dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R), m = Math.hypot(dx, dy), lim = R * 0.6, k = m > lim ? lim / m : 1;
    knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
    const dz = R * 0.2;
    if (m < dz) { held = []; joyDir = null; spdMul = 1; return; }
    spdMul = 0.55 + 0.45 * Math.min(1, (m - dz) / (R * 0.55));
    const ax = Math.abs(dx), ay = Math.abs(dy); let horiz = ax > ay;
    if (joyDir != null) { const wasH = joyDir === 1 || joyDir === 2; if (wasH !== horiz && (horiz ? ax < ay * 1.3 : ay < ax * 1.3)) horiz = wasH; }
    const hd = dx < 0 ? 1 : 2, vd = dy < 0 ? 3 : 0, pd = horiz ? hd : vd, sd = horiz ? vd : hd, sa = horiz ? ay : ax;
    joyDir = pd; held = sa > m * 0.38 ? [sd, pd] : [pd];
  }
  const joyEnd = e => { if (joyId !== null && e.pointerId !== joyId) return; joyId = null; held = []; joyDir = null; spdMul = 1; knob.style.transform = ''; };
  joy.onpointerdown = e => { e.preventDefault(); try { joy.setPointerCapture(e.pointerId); } catch (x) {} joyId = e.pointerId; joyMove(e); };
  joy.onpointermove = e => { if (e.pointerId === joyId) joyMove(e); };
  joy.onpointerup = joyEnd; joy.onpointercancel = joyEnd; joy.oncontextmenu = e => e.preventDefault();
  const aBtn = $('#rpgA'), aUp = () => { clearInterval(aT); aT = 0; };
  aBtn.onpointerdown = e => { e.preventDefault(); act(false); clearInterval(aT); aT = setInterval(() => act(true), 380); };
  aBtn.onpointerup = aUp; aBtn.onpointerleave = aUp; aBtn.onpointercancel = aUp; aBtn.oncontextmenu = e => e.preventDefault();
  $('#rpgBtnBag').onclick = () => toggleBag('tas');
  $('#rpgBtnCraft').onclick = () => toggleBag('buat');
  $('#rpgBtnEat').onclick = () => { eatBest(); hud(); };
  $('#rpgBtnQ').onclick = () => toggleBag('misi');
  const musBtn = $('#rpgBtnMus'), sfxBtn = $('#rpgBtnSfx');
  const musLbl = () => { musBtn.textContent = '♪ Musik: ' + (RpgAudio.bgmOn ? 'On' : 'Off'); sfxBtn.textContent = 'Efek: ' + (RpgAudio.sfxOn ? 'On' : 'Off'); };
  musBtn.onclick = () => { RpgAudio.unlock(); RpgAudio.toggleBgm(); musLbl(); };
  sfxBtn.onclick = () => { RpgAudio.unlock(); RpgAudio.toggleSfx(); musLbl(); RpgAudio.sfx('ui'); };
  musLbl();
  const unlockA = () => RpgAudio.unlock();
  window.addEventListener('pointerdown', unlockA, { passive: true }); window.addEventListener('keydown', unlockA);
  window.addEventListener('resize', onRs); window.addEventListener('orientationchange', onRs);

/* ---------- NPC berjalan ---------- */
  function npcStep(n, x, y) {
    if (Math.abs(x - n.hx) > 5 || Math.abs(y - n.hy) > 5) return false;
    if (!walk(x, y) || animalAt(x, y) || (x === P.tx && y === P.ty) || signAt(x, y)) return false;
    const c = tileAt(x, y); if (c !== 'g' && c !== 'f' && c !== 's' && c !== 'p') return false;
    n.x = x; n.y = y; return true;
  }
  function npcs(dt, now) {
    for (const n of M.npcs) {
      const sp = 2.6 * dt, mv = (a, b) => Math.abs(b - a) <= sp ? b : a + Math.sign(b - a) * sp, moving = n.vx !== n.x || n.vy !== n.y;
      n.vx = mv(n.vx, n.x); n.vy = mv(n.vy, n.y); n.ph += moving ? dt * 7 : 0;
      if (V.on && V.npc === n) n.busy = now + 1500;
      if (!moving && now >= n.nt && now >= n.busy) {
        if (Math.hypot(n.x - P.tx, n.y - P.ty) > 60) { n.nt = now + 2000; continue; }
        if (Math.random() < 0.7) { const d = (Math.random() * 4) | 0; n.dir = d; npcStep(n, n.x + DX[d], n.y + DY[d]); }
        n.nt = now + 700 + Math.random() * 2200;
      }
    }
  }
  const qProg = Q => { const a = S.q.a[Q.id]; if (!a) return 0; const [k, x, n] = Q.need; return k === 'bring' ? Math.min(n, S.inv[x] || 0) : k === 'kill' ? Math.min(n, a.c || 0) : (a.r ? 1 : 0); };
  const qGoal = Q => Q.need[0] === 'visit' ? 1 : Q.need[2];
  const qReady = Q => qProg(Q) >= qGoal(Q);
  const qText = Q => { const [k, x, n] = Q.need; return k === 'bring' ? `Bawa ${n} ${IT[x].n}` : k === 'kill' ? `Kalahkan ${n} ${RPG_ANI[x].n}` : `Temui ${x}`; };
  const rewardTxt = Q => Object.entries(Q.reward).map(([id, n]) => `${IT[id].n}${n > 1 ? ' x' + n : ''}`).join(', ');
  function qMark(n) {
    let m = ''; const Q = RPG_Q[n.n];
    if (Q && !S.q.d[Q.id]) m = S.q.a[Q.id] ? (qReady(Q) ? '?' : '…') : '!';
    for (const id in S.q.a) { const q2 = QBY[id]; if (q2 && q2.need[0] === 'visit' && q2.need[1] === n.n && !S.q.a[id].r) m = '!'; }
    return m;
  }
  function npcLabel(n, sx, sy, now) {
    const m = qMark(n), cx = sx + TS / 2;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.8)';
    if (Math.hypot(n.x - P.tx, n.y - P.ty) <= 5) { ctx.font = `bold ${SC * 3 + 2}px Archivo, sans-serif`; ctx.strokeText(n.n, cx, sy - SC * 2); ctx.fillStyle = '#fff'; ctx.fillText(n.n, cx, sy - SC * 2); }
    if (m) { ctx.font = `bold ${SC * 7}px Archivo, sans-serif`; const cy = sy - SC * 9 + Math.sin(now / 220) * 2; ctx.strokeText(m, cx, cy); ctx.fillStyle = m === '?' ? '#7CFFB2' : m === '!' ? '#FFD23F' : '#D0D0D0'; ctx.fillText(m, cx, cy); }
    ctx.textAlign = 'left';
  }

  /* ---------- visual novel anime: potret 2D berganti ekspresi (PNG di img/anime/) ---------- */
  const EXPR = ['normal', 'talk', 'blink', 'happy', 'sad', 'shock'], PORT = {};
  function loadPort(c, e) {
    const k = c + '_' + e; if (k in PORT) return Promise.resolve(PORT[k]);
    return new Promise(res => {
      const im = new Image();
      im.onload = () => { PORT[k] = im.src; res(im.src); };
      im.onerror = () => { if (e === 'normal') { PORT[k] = null; res(null); } else loadPort(c, 'normal').then(u => { PORT[k] = u; res(u); }); };
      im.src = 'img/anime/' + c + '_' + e + '.png?v=15';
    });
  }
  function setImg(img, c, e) { const w = c + '_' + e; img.dataset.want = w; loadPort(c, e).then(u => { if (u && img.dataset.want === w) img.src = u; }); }
  const V = { on: false, ch: 'mochi', lines: [], i: 0, base: 'normal', full: '', pos: 0, typing: false, tt: 0, mt: 0, bt: 0, choices: null, done: null, npc: null };
  const vn = $('#rpgVN'), vnImg = $('#vnImg'), vnName = $('#vnName'), vnText = $('#vnText'), vnNext = $('#vnNext'), vnCh = $('#vnCh'), vmImg = $('#vmImg');
  function vnOpen(ch, name, lines, choices, done) {
    clearInterval(V.tt); clearInterval(V.mt); clearInterval(V.bt);
    V.on = true; V.ch = ch; V.lines = lines; V.choices = choices || null; V.done = done || null; held = []; fish = null;
    EXPR.forEach(e => loadPort(ch, e));
    vnName.textContent = name; vn.hidden = false; root.classList.add('vn-open'); $('#rpgMini').hidden = true;
    RpgAudio.sfx('ui'); vnLine(0);
    V.bt = setInterval(() => { if (!V.on || V.typing || Math.random() > 0.5) return; setImg(vnImg, V.ch, 'blink'); setTimeout(() => { if (V.on && !V.typing) setImg(vnImg, V.ch, V.base); }, 140); }, 1500);
  }
  function vnLine(i) {
    V.i = i; const ln = V.lines[i]; V.full = ln[0]; V.base = ln[1] || 'normal'; V.pos = 0; V.typing = true;
    vnText.textContent = ''; vnNext.hidden = true; vnCh.innerHTML = '';
    setImg(vnImg, V.ch, V.base); vnImg.classList.remove('hop'); void vnImg.offsetWidth; vnImg.classList.add('hop');
    clearInterval(V.tt); clearInterval(V.mt); let n = 0;
    V.tt = setInterval(() => {
      V.pos = Math.min(V.full.length, V.pos + 1); vnText.textContent = V.full.slice(0, V.pos);
      if (V.pos % 3 === 0 && /\S/.test(V.full[V.pos - 1] || '')) RpgAudio.sfx('blip', V.ch.length % 5);
      if (V.pos >= V.full.length) vnEndType();
    }, 32);
    V.mt = setInterval(() => { n++; setImg(vnImg, V.ch, n % 2 ? 'talk' : V.base); }, 140);
  }
  function vnEndType() {
    clearInterval(V.tt); clearInterval(V.mt); V.typing = false; vnText.textContent = V.full; setImg(vnImg, V.ch, V.base);
    if (V.i < V.lines.length - 1) { vnNext.hidden = false; return; }
    if (V.choices && V.choices.length) {
      vnCh.innerHTML = '';
      V.choices.forEach(c => { const b = document.createElement('button'); b.type = 'button'; b.textContent = c[0]; b.onclick = ev => { ev.stopPropagation(); RpgAudio.sfx('ui'); const fn = c[1]; vnClose(true); if (fn) fn(); }; vnCh.appendChild(b); });
      return;
    }
    vnNext.hidden = false;
  }
  function vnAdvance() {
    if (!V.on) return;
    if (V.typing) { V.pos = V.full.length; vnEndType(); return; }
    if (V.i < V.lines.length - 1) { RpgAudio.sfx('ui'); vnLine(V.i + 1); return; }
    if (V.choices && V.choices.length) return;
    vnClose();
  }
  function vnClose(skipDone) {
    if (!V.on) return; V.on = false; V.npc = null; clearInterval(V.tt); clearInterval(V.mt); clearInterval(V.bt);
    vn.hidden = true; root.classList.remove('vn-open'); const d = V.done; V.done = null; if (d && !skipDone) d();
  }
  vn.onclick = () => vnAdvance();

  const miniCd = {}; let miniTO = 0, miniAn = 0;
  function mini(kind, force) {
    if (V.on || panelOpen()) return;
    const now = performance.now(), D = RPG_MINI[kind]; if (!D) return;
    if (!force && now < (miniCd[kind] || 0)) return;
    miniCd[kind] = now + (D.cd != null ? D.cd : 20000);
    const line = D.t[(Math.random() * D.t.length) | 0], el = $('#rpgMini');
    $('#vmName').textContent = 'Mochi-chan'; $('#vmText').textContent = line;
    el.hidden = false; el.classList.remove('in'); void el.offsetWidth; el.classList.add('in');
    let n = 0; clearInterval(miniAn); setImg(vmImg, 'mochi', D.e);
    miniAn = setInterval(() => { n++; setImg(vmImg, 'mochi', n % 2 ? 'talk' : D.e); }, 150);
    clearTimeout(miniTO);
    miniTO = setTimeout(() => { clearInterval(miniAn); setImg(vmImg, 'mochi', D.e); miniTO = setTimeout(() => { el.hidden = true; }, 1800); }, Math.min(3400, 1200 + line.length * 40));
  }

  /* ---------- dialog warga, misi, papan, bangunan ---------- */
  const talkCount = {}, seenSt = new Set();
  const npcSay = (n, ch, lines, choices) => { V.npc = n; vnOpen(ch, n.n, lines, choices); V.npc = n; };
  function qAccept(Q, n, ch) {
    S.q.a[Q.id] = { c: 0, r: 0 }; mark(); RpgAudio.sfx('quest'); toast('Misi diterima: ' + Q.title);
    npcSay(n, ch, [[Q.ok || 'Terima kasih! Aku tunggu ya.', 'happy'], ['Misi: ' + qText(Q) + ' · Hadiah: ' + rewardTxt(Q), 'normal']]);
  }
  function qComplete(Q, n, ch) {
    const [k, x, c] = Q.need;
    if (k === 'bring' && !has(x, c)) { toast('Bahan kurang.'); return; }
    const bak = JSON.stringify(S.inv); let lost = false;
    if (k === 'bring') take(x, c);
    for (const id in Q.reward) if (add(id, Q.reward[id]) < Q.reward[id]) lost = true;
    if (lost) { S.inv = JSON.parse(bak); toast('Tas penuh! Kosongkan tas dulu.', 'hot'); RpgAudio.sfx('no'); npcSay(n, ch, [['Tasmu penuh... rapikan dulu, lalu ambil hadiahnya ya!', 'shock']]); return; }
    delete S.q.a[Q.id]; S.q.d[Q.id] = 1; mark(); RpgAudio.sfx('done'); toast('Misi selesai: ' + Q.title + '! ' + rewardTxt(Q));
    npcSay(n, ch, [[Q.thanks, 'happy'], ['Hadiah: ' + rewardTxt(Q), 'happy']]);
  }
  function talkNpc(n) {
    n.dir = [3, 2, 1, 0][P.dir]; n.busy = performance.now() + 8000;
    const ch = n.ch || 'mochi', Q = RPG_Q[n.n];
    for (const id in S.q.a) {
      const q2 = QBY[id];
      if (q2 && q2.need[0] === 'visit' && q2.need[1] === n.n && !S.q.a[id].r) {
        S.q.a[id].r = 1; mark(); RpgAudio.sfx('quest'); toast('Misi diperbarui: ' + q2.title);
        npcSay(n, ch, [[`Oh, kamu diutus ${q2.giver}? Terima kasih sudah jauh-jauh datang!`, 'happy'], ['Sampaikan salamku balik ya. Kembalilah ke sana untuk ambil hadiahmu!', 'happy']]); return;
      }
    }
    if (Q && !S.q.d[Q.id]) {
      if (S.q.a[Q.id]) {
        if (qReady(Q)) npcSay(n, ch, [[Q.ready, 'happy']], [[Q.need[0] === 'bring' ? 'Serahkan bahan' : 'Selesaikan misi', () => qComplete(Q, n, ch)], ['Nanti dulu', null]]);
        else npcSay(n, ch, [[Q.remind, 'normal'], [`Misi: ${qText(Q)} (${qProg(Q)}/${qGoal(Q)})`, 'normal']]);
        return;
      }
      npcSay(n, ch, Q.offer, [['Terima misi', () => qAccept(Q, n, ch)], ['Nanti saja', () => npcSay(n, ch, [['Oh begitu... kalau berubah pikiran, kabari aku ya.', 'sad']])]]);
      return;
    }
    const c = talkCount[n.n] = (talkCount[n.n] || 0) + 1, pool = [n.say].concat(n.more || []);
    const lines = [[pool[c % pool.length], c % 2 ? 'happy' : 'normal']];
    if (Q && S.q.d[Q.id] && c % 3 === 0) lines.push(['Makasih lagi ya buat bantuanmu tadi!', 'happy']);
    npcSay(n, ch, lines);
  }
  const STLINE = { meja: 'Ini Meja Kerja! Di sini kamu bisa membuat kapak, beliung, pedang, dan perlengkapan.', api: 'Api Unggun! Berdiri di dekatnya untuk memasak daging dan ikan.', tungku: 'Tungku! Lebur bijih besi dan emas jadi batangan di sini, butuh Batu Bara ya.' };
  function stationVN(st) {
    const open = () => openPanel(st.t === 'meja' ? 'buat' : 'masak', st);
    if (seenSt.has(st.t)) { open(); return; }
    seenSt.add(st.t); vnOpen('mochi', 'Mochi-chan', [[STLINE[st.t], 'happy']], null, open);
  }

  function say(who, text) {
    const el = $('#rpgSay'); if (!el) return;
    el.hidden = false; el.innerHTML = `<b>${esc(who)}</b>: ${esc(text)}`;
    clearTimeout(sayTO); sayTO = setTimeout(() => { el.hidden = true; }, 4500);
  }
  function act(rep) {
    if (V.on) { if (!rep) vnAdvance(); return; }
    if (panelOpen()) return;
    const now = performance.now();
    if (fish) { if (!rep) fishAct(now); return; }
    const e = targetAnimal(); if (e) { attack(e, now); return; }
    const x = P.tx + DX[P.dir], y = P.ty + DY[P.dir];
    const n = npcAt(x, y), s = signAt(x, y), st = stAt(x, y);
    if (n) { if (!rep) talkNpc(n); return; }
    if (s) { if (!rep) vnOpen('mochi', 'Mochi-chan', [['Ada papan tulisan! Kita baca ya~', 'happy'], ['"' + s.t + '"', 'normal']]); return; }
    if (st) { if (!rep) stationVN(st); return; }
    if (now < gcd) return;
    const c = tileAt(x, y), k = y * W + x;
    if (c === 't' && !depl.has(k)) { gcd = now + 380; chop(x, y, k, now); }
    else if (c === 'r' && !depl.has(k)) { gcd = now + 380; mine(x, y, k, now); }
    else if (c === 'f' && !depl.has(k)) { if (!rep) pickFlower(x, y, k, now); }
    else if (c === 'w') { if (!rep) cast(x, y, now); }
  }

  function frame(now) {
    if (stopped) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    DN = rpgDay();
    if (DN.night !== lastNight) { lastNight = DN.night; RpgAudio.setNight(DN.night); RpgAudio.sfx(DN.night ? 'dusk' : 'dawn'); mini(DN.night ? 'night' : 'day', true); }
    // gerak saya
    const arrived = Math.abs(P.vx - P.tx) < 0.001 && Math.abs(P.vy - P.ty) < 0.001;
    if (arrived && held.length && !panelOpen() && !V.on) {
      const top = held[held.length - 1]; P.dir = top;
      for (let i = held.length - 1; i >= 0; i--) {
        const d = held[i], nx = P.tx + DX[d], ny = P.ty + DY[d];
        if (free(nx, ny)) { P.dir = d; P.tx = nx; P.ty = ny; if (++stepN % 2 === 0) RpgAudio.sfx('step'); break; }
      }
    }
    const sp = 6.5 * dt * spdMul;
    const mv = (a, b) => Math.abs(b - a) <= sp ? b : a + Math.sign(b - a) * sp;
    const moving = P.vx !== P.tx || P.vy !== P.ty;
    P.vx = mv(P.vx, P.tx); P.vy = mv(P.vy, P.ty);
    P.ph += moving ? dt * 9 : 0;
    // gerak pemain lain
    for (const o of others.values()) {
      if (Math.abs(o.vx - o.tx) + Math.abs(o.vy - o.ty) > 8) { o.vx = o.tx; o.vy = o.ty; }
      const s2 = 8 * dt; o.mov = o.vx !== o.tx || o.vy !== o.ty;
      o.vx = Math.abs(o.tx - o.vx) <= s2 ? o.tx : o.vx + Math.sign(o.tx - o.vx) * s2;
      o.vy = Math.abs(o.ty - o.vy) <= s2 ? o.ty : o.vy + Math.sign(o.ty - o.vy) * s2;
      o.ph = (o.ph || 0) + (o.mov ? dt * 9 : 0);
    }
    survival(dt); animals(dt, now); npcs(dt, now); fishCheck(now);
    if (now - lastSpawn > 2000) { lastSpawn = now; spawnTick(); regrow(now); }
    hudAcc += dt; if (hudAcc >= 0.25) { hudAcc = 0; hud(); }
    render(now);
    raf = requestAnimationFrame(frame);
  }

  function ppImg(p) {
    const c = ppCache[p.id];
    if (!c || !c.src) return null;
    let i = imgs[p.id];
    if (!i || i.s !== c.src) { const im = new Image(); im.src = c.src; i = imgs[p.id] = { s: c.src, im }; }
    return i.im.complete && i.im.naturalWidth ? i.im : null;
  }
  function label(p, cx, top) {
    const rl = ROLE_LABEL[p.role] ? '[' + ROLE_LABEL[p.role] + ']' : '';
    const nm = p.role === 'owner' ? 'MochiLyn' : p.nama;
    ctx.font = `bold ${SC * 4 + 2}px Archivo, sans-serif`; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(nm).width, r = SC * 4 + 1, total = r * 2 + 4 + tw;
    const x0 = Math.round(cx - total / 2), y0 = top - r - (rl ? SC * 5 : 0);
    ctx.save(); ctx.beginPath(); ctx.arc(x0 + r, y0, r, 0, 7); ctx.clip();
    const im = ppImg(p);
    if (im) ctx.drawImage(im, x0, y0 - r, r * 2, r * 2);
    else { ctx.fillStyle = SHIRT[p.id % 8]; ctx.fillRect(x0, y0 - r, r * 2, r * 2); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(String(nm).slice(0, 1).toUpperCase(), x0 + r, y0 + 1); }
    ctx.restore(); ctx.textAlign = 'left';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.strokeText(nm, x0 + r * 2 + 4, y0); ctx.fillStyle = '#fff'; ctx.fillText(nm, x0 + r * 2 + 4, y0);
    if (rl) { ctx.font = `bold ${SC * 3 + 2}px Archivo, sans-serif`; ctx.textAlign = 'center'; ctx.strokeText(rl, cx, y0 - r - SC * 2); ctx.fillStyle = p.role === 'owner' ? '#D2A8FF' : '#7BE0B8'; ctx.fillText(rl, cx, y0 - r - SC * 2); ctx.textAlign = 'left'; }
  }
  function bubble(uid, cx, top) {
    const b = bubbles.get(uid); if (!b) return;
    if (b.until < performance.now()) { bubbles.delete(uid); return; }
    ctx.font = `bold ${SC * 4}px Archivo, sans-serif`; ctx.textBaseline = 'middle';
    const t = b.t.length > 40 ? b.t.slice(0, 38) + '…' : b.t, w = ctx.measureText(t).width + 12, h = SC * 8;
    const x = Math.round(cx - w / 2), y = top - h - 4;
    ctx.fillStyle = '#fff'; ctx.fillRect(x, y, w, h); ctx.fillRect(Math.round(cx) - 3, y + h, 6, 4);
    ctx.fillStyle = '#12342B'; ctx.textAlign = 'center'; ctx.fillText(t, cx, y + h / 2 + 1); ctx.textAlign = 'left';
  }
  function render(now) {
    const cw = cv.width, ch = cv.height;
    const camX = P.vx * TS + TS / 2 - cw / 2, camY = P.vy * TS + TS / 2 - ch / 2;
    ctx.fillStyle = '#3A7BD5'; ctx.fillRect(0, 0, cw, ch);
    const x0 = Math.max(0, Math.floor(camX / TS)), y0 = Math.max(0, Math.floor(camY / TS));
    const x1 = Math.min(W - 1, Math.ceil((camX + cw) / TS)), y1 = Math.min(H - 1, Math.ceil((camY + ch) / TS));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      let c = M.tiles[y][x], ore = '';
      const d = depl.size ? depl.get(y * W + x) : null;
      if (d) c = d.k === 't' ? 'T' : d.k === 'r' ? 'R' : 'g'; else if (c === 'r') ore = oreAt(x, y);
      ctx.drawImage(tileImg(c, x, y, ore), Math.round(x * TS - camX), Math.round(y * TS - camY), TS, TS);
    }
    // kemajuan menebang / menambang
    hits.forEach((h, k) => {
      if (now - h.t > 2000) return;
      const bx = Math.round((k % W) * TS - camX), by = Math.round(((k / W) | 0) * TS - camY);
      ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(bx + 4, by + 2, TS - 8, 6);
      ctx.fillStyle = '#FFD23F'; ctx.fillRect(bx + 5, by + 3, Math.round((TS - 10) * Math.min(1, h.n / h.max)), 4);
    });
    // semua yang berdiri, urut dari atas ke bawah
    const list = [];
    const inView = (x, y) => x >= x0 - 1 && x <= x1 + 1 && y >= y0 - 1 && y <= y1 + 1;
    M.npcs.forEach(n => list.push({ y: n.vy, f: () => { const sx = Math.round(n.vx * TS - camX), sy = Math.round(n.vy * TS - camY); drawPerson(n.c * 5 + 2, n.dir, Math.floor(n.ph) % 2, sx, sy); npcLabel(n, sx, sy, now); } }));
    const stDraw = s => { if (inView(s.x, s.y)) list.push({ y: s.y, f: () => stationSprite(ctx, Math.round(s.x * TS - camX), Math.round(s.y * TS - camY), s.t, now) }); };
    M.stations.forEach(stDraw); S.placed.forEach(stDraw);
    for (const a of ANIM) {
      if (!inView(a.x, a.y)) continue;
      list.push({ y: a.vy, f: () => {
        const sx = Math.round(a.vx * TS - camX), sy = Math.round(a.vy * TS - camY);
        drawSpr('a' + a.k + a.fx + (Math.floor(a.ph) % 2), animalSprite, [a.k, a.fx, Math.floor(a.ph) % 2, false], sx, sy, now < a.flash);
        const T = RPG_ANI[a.k];
        if (a.hp < T.hp) { ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(sx + 2, sy - 6, TS - 4, 5); ctx.fillStyle = a.k === 'serigala' ? '#FF5A5A' : '#5BD66B'; ctx.fillRect(sx + 3, sy - 5, Math.round((TS - 6) * a.hp / T.hp), 3); }
      } });
    }
    for (const o of others.values()) list.push({ y: o.vy, f: () => { const sx = Math.round(o.vx * TS - camX), sy = Math.round(o.vy * TS - camY); o.role === 'owner' ? drawGirl(o.dir, o.ph || 0, sx, sy) : drawPerson(o.id, o.dir, Math.floor(o.ph || 0) % 2, sx, sy); label(o, sx + TS / 2, sy - 2); bubble(o.id, sx + TS / 2, sy - SC * 8); } });
    list.push({ y: P.vy, f: () => {
      const sx = Math.round(P.vx * TS - camX), sy = Math.round(P.vy * TS - camY);
      meP.role === 'owner' ? drawGirl(P.dir, P.ph, sx, sy) : drawPerson(meP.id, P.dir, Math.floor(P.ph) % 2, sx, sy);
      label(meP, sx + TS / 2, sy - 2); bubble(meP.id, sx + TS / 2, sy - SC * 8);
      if (fish) {
        const bx = Math.round(fish.tx * TS + TS / 2 - camX), by = Math.round(fish.ty * TS + TS / 2 - camY + (fish.s === 'bite' ? Math.sin(now / 50) * 3 + 3 : Math.sin(now / 400) * 1.5));
        ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(sx + TS * 0.8, sy + TS * 0.3); ctx.lineTo(bx, by); ctx.stroke();
        ctx.fillStyle = '#E63946'; ctx.beginPath(); ctx.arc(bx, by, 3, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(bx - 1, by - 3, 2, 2);
        if (fish.s === 'bite') { ctx.font = `bold ${SC * 8}px Archivo, sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText('!', sx + TS / 2, sy - SC * 14); ctx.fillStyle = '#FFD23F'; ctx.fillText('!', sx + TS / 2, sy - SC * 14); ctx.textAlign = 'left'; }
      }
    } });
    list.sort((a, b) => a.y - b.y).forEach(i => i.f());
    // efek tebasan dan angka damage
    for (let i = slash.length - 1; i >= 0; i--) {
      const s = slash[i]; if (now > s.until) { slash.splice(i, 1); continue; }
      const sx = Math.round(s.x * TS - camX), sy = Math.round(s.y * TS - camY);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx + 3, sy + 3); ctx.lineTo(sx + TS - 3, sy + TS - 3); ctx.moveTo(sx + TS - 3, sy + 3); ctx.lineTo(sx + 3, sy + TS - 3); ctx.stroke();
    }
    ctx.font = `bold ${SC * 5}px Archivo, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i]; if (now > f.until) { fx.splice(i, 1); continue; }
      const k = 1 - (f.until - now) / 900, px = Math.round(f.x * TS - camX + TS / 2), py = Math.round(f.y * TS - camY - k * TS * 0.9);
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.strokeText(f.t, px, py); ctx.fillStyle = f.c; ctx.fillText(f.t, px, py);
    }
    ctx.textAlign = 'left';
    lighting(camX, camY, now);
    if (now < flashRed) { ctx.fillStyle = 'rgba(230,30,30,.28)'; ctx.fillRect(0, 0, cw, ch); }
    // nama tempat
    let pn2 = 'Alam liar', best = 1e9;
    for (const p of M.places) { const d = Math.hypot(p.x - P.tx, p.y - P.ty); if (d <= p.r && d < best) { best = d; pn2 = p.n; } }
    if (pn2 !== place) { place = pn2; $('#rpgPlace').textContent = pn2; }
  }

  /* sinkronisasi + chat */
  function addChat(list) {
    const box = $('#rpgLog'); if (!box) return;
    const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60, pps = [];
    for (const m of list) {
      if (m.id <= after) continue;
      after = m.id; pps.push({ uid: m.uid, pv: m.pv });
      bubbles.set(m.uid, { t: m.isi, until: performance.now() + 6000 });
      const el = document.createElement('div'); el.className = 'rpg-line';
      el.innerHTML = avaHtml(m.uid, m.nama) + `<span>${nameHtml(m.nama, m.role)}: ${esc(m.isi)}</span>`;
      box.appendChild(el);
    }
    while (box.children.length > 60) box.removeChild(box.firstChild);
    loadPps(pps);
    if (stick) box.scrollTop = box.scrollHeight;
  }
  async function sync() {
    if (stopped) return;
    clearTimeout(gTimer);
    try {
      const r = await gRpc('rpg_sync', { p_x: P.tx, p_y: P.ty, p_arah: P.dir, p_after: after });
      if (stopped) return;
      if (r.error) { stopped = true; cancelAnimationFrame(raf); app.innerHTML = `<a class="back" href="#games">Games</a><section class="notice"><h2>Sesi habis</h2><p>${esc(gErr(r))}</p></section>`; return; }
      if (r.koreksi) { P.tx = P.vx = r.koreksi.x; P.ty = P.vy = r.koreksi.y; }
      const seen = new Set(), pps = [{ uid: meP.id, pv: meP.pv }];
      for (const p of r.pemain) {
        seen.add(p.id); pps.push({ uid: p.id, pv: p.pv });
        const o = others.get(p.id);
        if (o) Object.assign(o, { tx: p.x, ty: p.y, dir: p.arah, nama: p.nama, role: p.role, pv: p.pv });
        else others.set(p.id, { id: p.id, tx: p.x, ty: p.y, vx: p.x, vy: p.y, dir: p.arah, nama: p.nama, role: p.role, pv: p.pv, ph: 0 });
      }
      for (const id of [...others.keys()]) if (!seen.has(id)) others.delete(id);
      loadPps(pps);
      const on = $('#rpgOn'); if (on) on.textContent = (others.size + 1) + ' pemain online';
      addChat(r.chat || []);
    } catch (e) { const er = $('#rpgErr'); if (er) er.textContent = gNet(e); }
    if (!stopped) gTimer = setTimeout(sync, 500);
  }
  $('#rpgF').onsubmit = async e => {
    e.preventDefault();
    const inp = $('#rpgIn'), t = inp.value.trim(); if (!t) return;
    inp.value = ''; $('#rpgErr').textContent = '';
    try { const r = await gRpc('rpg_chat_kirim', { p_isi: t }); if (r.error) $('#rpgErr').textContent = gErr(r); else sync(); }
    catch (x) { $('#rpgErr').textContent = gNet(x); }
  };

  gCleanup = () => {
    stopped = true; cancelAnimationFrame(raf); clearInterval(saveTimer); clearInterval(aT); clearInterval(V.tt); clearInterval(V.mt); clearInterval(V.bt); clearInterval(miniAn); clearTimeout(miniTO); window.removeEventListener('pointerdown', unlockA); window.removeEventListener('keydown', unlockA); RpgAudio.stop();
    window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('resize', onRs); window.removeEventListener('orientationchange', onRs); document.body.classList.remove('rpg-land'); window.removeEventListener('pagehide', onHide);
    dirty = true; flush();
  };
  for (let i = 0; i < 6; i++) spawnTick();
  RpgAudio.setNight(DN.night); EXPR.forEach(e => loadPort('mochi', e));
  hud(); drawPanel();
  raf = requestAnimationFrame(frame);
  sync();
}
