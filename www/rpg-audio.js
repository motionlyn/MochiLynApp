/* Audio RPG: musik latar + sound effect, semuanya dibuat langsung oleh browser (WebAudio), tanpa file suara.
   Musik siang: ceria (C mayor). Musik malam: pelan dan misterius (A minor). Mulai setelah layar disentuh pertama kali. */
const RpgAudio = (() => {
  let ac = null, master, bgm, sfx, timer = 0, nextT = 0, step = 0, night = false, running = false, noiseBuf = null;
  const pref = (() => { try { return JSON.parse(localStorage.getItem('rpgaudio') || '{}'); } catch (e) { return {}; } })();
  const on = { bgm: pref.bgm !== false, sfx: pref.sfx !== false };
  const savePref = () => { try { localStorage.setItem('rpgaudio', JSON.stringify(on)); } catch (e) {} };
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  /* ---- lagu ---- */
  const DAY = {
    bpm: 96,
    bass: [48, 45, 41, 43, 48, 45, 41, 43], pad: [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62], [60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]],
    mel: [[76, 0, 79, 0, 84, 83, 79, 0], [81, 0, 79, 76, 0, 72, 76, 0], [77, 0, 81, 0, 84, 81, 77, 0], [79, 0, 83, 0, 86, 83, 79, 74],
          [84, 0, 83, 81, 79, 0, 76, 0], [76, 79, 81, 0, 84, 0, 81, 79], [77, 81, 84, 0, 81, 77, 0, 72], [74, 79, 83, 0, 86, 0, 79, 0]]
  };
  const NIGHT = {
    bpm: 70,
    bass: [45, 41, 48, 40], pad: [[57, 60, 64], [53, 57, 60], [55, 60, 64], [52, 56, 59]],
    mel: [[76, 0, 0, 0, 81, 0, 79, 0], [77, 0, 0, 0, 81, 0, 84, 0], [79, 0, 0, 0, 84, 0, 83, 0], [80, 0, 0, 0, 83, 0, 76, 0]]
  };

  function init() {
    if (ac) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC(); master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
    bgm = ac.createGain(); bgm.gain.value = on.bgm ? 0.5 : 0; bgm.connect(master);
    sfx = ac.createGain(); sfx.gain.value = on.sfx ? 0.9 : 0; sfx.connect(master);
    const len = ac.sampleRate; noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  function tone(dest, f, t, dur, type, vol, f2, att) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    const a = att || 0.01; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dest, t, dur, vol, ftype, f0, f1, q) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const fl = ac.createBiquadFilter(); fl.type = ftype || 'lowpass'; fl.frequency.setValueAtTime(f0 || 1000, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur); if (q) fl.Q.value = q;
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(dest); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }

  function playStep(i, t) {
    const S = night ? NIGHT : DAY, sp = 60 / S.bpm / 2; // 8th note
    const bar = Math.floor(i / 8) % S.bass.length, k = i % 8;
    if (k === 0) { // bass + pad
      const bd = sp * 8;
      tone(bgm, mtof(S.bass[bar]), t, bd * 0.9, 'triangle', night ? 0.16 : 0.2, 0, 0.03);
      S.pad[bar].forEach(m => { tone(bgm, mtof(m), t, bd, 'sine', night ? 0.05 : 0.06, 0, 0.25); tone(bgm, mtof(m) * 1.004, t, bd, 'triangle', 0.02, 0, 0.3); });
    }
    if (!night) {
      if (k % 2 === 0) { const p = S.pad[bar][(k / 2) % 3]; tone(bgm, mtof(p + 12), t, sp * 1.6, 'square', 0.022, 0, 0.005); }
      if (k === 4) tone(bgm, mtof(S.bass[bar] + 12), t, sp * 1.2, 'triangle', 0.08, 0, 0.005);
    }
    const m = S.mel[bar][k];
    if (m) {
      if (night) { tone(bgm, mtof(m), t, sp * 4, 'sine', 0.13, 0, 0.01); tone(bgm, mtof(m) * 2, t, sp * 3, 'sine', 0.035, 0, 0.01); }
      else { tone(bgm, mtof(m), t, sp * 1.7, 'triangle', 0.15, 0, 0.012); tone(bgm, mtof(m) * 2, t, sp * 1.2, 'sine', 0.03, 0, 0.01); }
    }
  }
  function tick() {
    if (!ac || !running) return;
    const S = night ? NIGHT : DAY, sp = 60 / S.bpm / 2;
    if (nextT < ac.currentTime - 0.3) nextT = ac.currentTime + 0.05;
    while (nextT < ac.currentTime + 0.25) {
      if (on.bgm) playStep(step, nextT);
      step++; nextT += sp;
      if (step % (8 * S.bass.length) === 0 && step > 0) step = 0;
    }
  }
  function start() { if (running || !ac) return; running = true; nextT = ac.currentTime + 0.1; step = 0; timer = setInterval(tick, 80); }

  const api = {
    unlock() { init(); if (!ac) return; if (ac.state === 'suspended') ac.resume(); start(); },
    setNight(n) { if (n !== night) { night = n; step = 0; if (ac) nextT = ac.currentTime + 0.3; } },
    stop() { running = false; clearInterval(timer); if (ac) { try { ac.close(); } catch (e) {} ac = null; } },
    get bgmOn() { return on.bgm; }, get sfxOn() { return on.sfx; },
    toggleBgm() { on.bgm = !on.bgm; savePref(); if (bgm) bgm.gain.value = on.bgm ? 0.5 : 0; return on.bgm; },
    toggleSfx() { on.sfx = !on.sfx; savePref(); if (sfx) sfx.gain.value = on.sfx ? 0.9 : 0; return on.sfx; },
    sfx(name, a) {
      if (!ac || !on.sfx || ac.state !== 'running') return;
      const t = ac.currentTime + 0.005, D = sfx;
      switch (name) {
        case 'step': noise(D, t, 0.07, 0.05 + Math.random() * 0.02, 'lowpass', 500 + Math.random() * 300, 200); break;
        case 'chop': noise(D, t, 0.12, 0.35, 'bandpass', 900, 300, 1.2); tone(D, 150, t, 0.12, 'square', 0.18, 70); break;
        case 'mine': tone(D, 1500 + Math.random() * 300, t, 0.09, 'triangle', 0.22, 900); tone(D, 2300, t + 0.02, 0.07, 'square', 0.07, 1400); noise(D, t, 0.06, 0.25, 'highpass', 2500); break;
        case 'break': noise(D, t, 0.3, 0.4, 'lowpass', 1800, 200); tone(D, 220, t, 0.25, 'sawtooth', 0.12, 60); break;
        case 'get': tone(D, 880, t, 0.1, 'square', 0.12); tone(D, 1320, t + 0.07, 0.16, 'square', 0.12); break;
        case 'flower': tone(D, 1046, t, 0.12, 'sine', 0.2); tone(D, 1568, t + 0.08, 0.2, 'sine', 0.16); break;
        case 'slash': noise(D, t, 0.14, 0.3, 'bandpass', 3500, 700, 0.8); break;
        case 'hit': tone(D, 180, t, 0.18, 'sawtooth', 0.25, 60); noise(D, t, 0.12, 0.3, 'lowpass', 900, 200); break;
        case 'hurt': tone(D, 260, t, 0.3, 'sawtooth', 0.3, 70); noise(D, t, 0.2, 0.3, 'lowpass', 700, 150); break;
        case 'kill': tone(D, 523, t, 0.08, 'square', 0.14); tone(D, 392, t + 0.08, 0.08, 'square', 0.14); tone(D, 784, t + 0.17, 0.2, 'square', 0.16); break;
        case 'cast': noise(D, t, 0.3, 0.2, 'bandpass', 400, 2500, 1); break;
        case 'bite': tone(D, 1400, t, 0.1, 'sine', 0.3); tone(D, 1400, t + 0.14, 0.1, 'sine', 0.3); break;
        case 'splash': noise(D, t, 0.35, 0.3, 'lowpass', 1500, 300); tone(D, 500, t, 0.2, 'sine', 0.12, 200); break;
        case 'eat': for (let i = 0; i < 3; i++) noise(D, t + i * 0.11, 0.07, 0.3, 'bandpass', 1800, 600, 1.5); break;
        case 'craft': tone(D, 1200, t, 0.06, 'square', 0.14); tone(D, 1200, t + 0.13, 0.06, 'square', 0.14); tone(D, 784, t + 0.28, 0.12, 'triangle', 0.2); tone(D, 1047, t + 0.38, 0.22, 'triangle', 0.2); break;
        case 'ui': tone(D, 660, t, 0.06, 'square', 0.1); tone(D, 880, t + 0.05, 0.07, 'square', 0.1); break;
        case 'close': tone(D, 660, t, 0.06, 'square', 0.1); tone(D, 440, t + 0.05, 0.08, 'square', 0.1); break;
        case 'blip': tone(D, 420 + (a || 0) * 55 + Math.random() * 40, t, 0.05, 'square', 0.07); break;
        case 'quest': [523, 659, 784].forEach((f, i) => tone(D, f, t + i * 0.1, 0.18, 'triangle', 0.22)); break;
        case 'done': [523, 659, 784, 1047, 1319].forEach((f, i) => tone(D, f, t + i * 0.09, 0.28, 'triangle', 0.22)); break;
        case 'no': tone(D, 220, t, 0.14, 'square', 0.14, 160); break;
        case 'die': tone(D, 400, t, 0.8, 'sawtooth', 0.22, 40); break;
        case 'dawn': [784, 988, 1175].forEach((f, i) => tone(D, f, t + i * 0.16, 0.5, 'sine', 0.18)); break;
        case 'dusk': [988, 784, 587].forEach((f, i) => tone(D, f, t + i * 0.2, 0.55, 'sine', 0.18)); break;
        case 'howl': tone(D, 300, t, 1.4, 'sine', 0.12, 620, 0.5); break;
      }
    }
  };
  return api;
})();
