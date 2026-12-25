/*
 * 쌉앤쌉 골프게임 — Web Audio 합성 효과음 (외부 오디오 파일 없음)
 */
window.BirdieAudio = (function () {
  'use strict';
  var AC = window.AudioContext || window.webkitAudioContext;
  var ctx = null, master = null, muted = false, noiseBuf = null;

  function ensure() {
    if (!AC) return null;
    try {
      if (!ctx) {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.9;
        master.connect(ctx.destination);
        // 1초 화이트노이즈 버퍼
        var len = Math.floor(ctx.sampleRate * 1.0);
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      return ctx;
    } catch (e) { return null; }
  }

  function tone(o) {
    var c = ensure(); if (!c || muted) return;
    try {
      var t0 = c.currentTime + (o.delay || 0);
      var osc = c.createOscillator(), g = c.createGain();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.f, t0);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + (o.dur || 0.15));
      var v = (o.vol == null ? 0.3 : o.vol);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(v, t0 + (o.attack || 0.008));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.dur || 0.15));
      osc.connect(g); g.connect(master);
      osc.start(t0); osc.stop(t0 + (o.dur || 0.15) + 0.05);
    } catch (e) {}
  }

  function noise(o) {
    var c = ensure(); if (!c || muted || !noiseBuf) return;
    try {
      var t0 = c.currentTime + (o.delay || 0);
      var src = c.createBufferSource(); src.buffer = noiseBuf;
      var f = c.createBiquadFilter();
      f.type = o.filter || 'lowpass';
      f.frequency.setValueAtTime(o.f || 1000, t0);
      if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.to), t0 + (o.dur || 0.15));
      f.Q.value = o.q == null ? 0.7 : o.q;
      var g = c.createGain();
      var v = (o.vol == null ? 0.3 : o.vol);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(v, t0 + (o.attack || 0.004));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.dur || 0.15));
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t0, Math.random() * 0.4); src.stop(t0 + (o.dur || 0.15) + 0.05);
    } catch (e) {}
  }

  function chord(freqs, step, dur, vol, type, delay) {
    freqs.forEach(function (f, i) {
      tone({ f: f, dur: dur, type: type || 'triangle', vol: vol == null ? 0.18 : vol, delay: (delay || 0) + i * step });
    });
  }

  var api = {
    unlock: function () { ensure(); },
    setMuted: function (m) { muted = !!m; },
    isMuted: function () { return muted; },

    hit: function (clubId) {
      if (clubId === 'W1') {
        noise({ filter: 'lowpass', f: 1500, to: 300, dur: 0.2, vol: 0.75 });
        tone({ f: 115, to: 52, dur: 0.24, type: 'sine', vol: 0.55 });
        noise({ filter: 'bandpass', f: 2600, q: 1.2, dur: 0.035, vol: 0.55 });
      } else if (clubId === 'I7') {
        noise({ filter: 'bandpass', f: 1500, to: 700, q: 0.9, dur: 0.11, vol: 0.6 });
        tone({ f: 190, to: 110, dur: 0.11, type: 'sine', vol: 0.32 });
      } else if (clubId === 'PW') {
        noise({ filter: 'bandpass', f: 1900, to: 900, q: 1.0, dur: 0.1, vol: 0.55 });
        tone({ f: 230, to: 150, dur: 0.1, type: 'sine', vol: 0.25 });
      } else {
        api.putt();
      }
    },
    putt: function () {
      tone({ f: 640, to: 420, dur: 0.06, type: 'triangle', vol: 0.3 });
      noise({ filter: 'highpass', f: 2200, dur: 0.025, vol: 0.2 });
    },
    // 정타! — 맑고 청량한 2음 차임
    sweet: function () {
      tone({ f: 1318.5, dur: 0.16, type: 'triangle', vol: 0.26 });
      tone({ f: 1975.5, dur: 0.22, type: 'triangle', vol: 0.22, delay: 0.055 });
      tone({ f: 2637, dur: 0.3, type: 'sine', vol: 0.13, delay: 0.11 });
      noise({ filter: 'highpass', f: 5200, dur: 0.05, vol: 0.1, delay: 0.02 });
    },
    // GOOD — 가벼운 두 음
    good: function () {
      tone({ f: 880, dur: 0.11, type: 'triangle', vol: 0.17 });
      tone({ f: 1174.7, dur: 0.15, type: 'triangle', vol: 0.13, delay: 0.05 });
    },
    // MISS — 뚱뚱한 엇박 / 둔탁한 미스샷
    miss: function () {
      noise({ filter: 'lowpass', f: 420, to: 120, dur: 0.24, vol: 0.55 });
      tone({ f: 128, to: 58, dur: 0.24, type: 'square', vol: 0.16 });
      tone({ f: 96, to: 66, dur: 0.22, type: 'sine', vol: 0.3, delay: 0.02 });
    },
    land: function (surface) {
      if (surface === 'green') noise({ filter: 'lowpass', f: 500, dur: 0.06, vol: 0.18 });
      else if (surface === 'fairway') noise({ filter: 'lowpass', f: 380, dur: 0.08, vol: 0.22 });
      else if (surface === 'rough') noise({ filter: 'bandpass', f: 900, to: 500, dur: 0.12, vol: 0.3 });
    },
    sand: function () {
      noise({ filter: 'lowpass', f: 900, to: 220, dur: 0.3, vol: 0.5 });
      noise({ filter: 'bandpass', f: 2400, q: 0.6, dur: 0.12, vol: 0.2, delay: 0.03 });
    },
    water: function () {
      noise({ filter: 'bandpass', f: 1600, to: 280, q: 0.8, dur: 0.5, vol: 0.55 });
      tone({ f: 420, to: 860, dur: 0.11, type: 'sine', vol: 0.18, delay: 0.06 });
      tone({ f: 520, to: 1040, dur: 0.1, type: 'sine', vol: 0.14, delay: 0.16 });
      tone({ f: 360, to: 720, dur: 0.12, type: 'sine', vol: 0.12, delay: 0.27 });
    },
    tree: function () {
      noise({ filter: 'bandpass', f: 1100, q: 0.8, dur: 0.09, vol: 0.5 });
      noise({ filter: 'highpass', f: 2600, dur: 0.16, vol: 0.22, delay: 0.02 });
      tone({ f: 95, to: 60, dur: 0.14, type: 'sine', vol: 0.4 });
    },
    lip: function () {
      tone({ f: 980, to: 760, dur: 0.035, type: 'triangle', vol: 0.3 });
      tone({ f: 880, to: 640, dur: 0.04, type: 'triangle', vol: 0.26, delay: 0.06 });
      noise({ filter: 'bandpass', f: 2100, q: 3, dur: 0.04, vol: 0.3 });
    },
    cup: function () {
      noise({ filter: 'bandpass', f: 1800, q: 2.2, dur: 0.045, vol: 0.5 });
      tone({ f: 260, to: 150, dur: 0.12, type: 'sine', vol: 0.35 });
      noise({ filter: 'bandpass', f: 1500, q: 2.5, dur: 0.03, vol: 0.3, delay: 0.07 });
      noise({ filter: 'bandpass', f: 1700, q: 2.5, dur: 0.03, vol: 0.22, delay: 0.13 });
    },
    score: function (kind) {
      if (kind === 'ace' || kind === 'albatross' || kind === 'eagle') {
        chord([523, 659, 784, 1047, 1319], 0.085, 0.5, 0.2, 'triangle', 0.12);
        chord([1047, 1319, 1568], 0.03, 0.35, 0.08, 'sine', 0.5);
        chord([261, 329, 392], 0.0, 0.7, 0.12, 'sawtooth', 0.12);
      } else if (kind === 'birdie') {
        chord([523, 659, 784, 1047], 0.09, 0.42, 0.2, 'triangle', 0.1);
        tone({ f: 1319, dur: 0.45, type: 'sine', vol: 0.14, delay: 0.48 });
      } else if (kind === 'par') {
        chord([523, 659, 784], 0.085, 0.3, 0.15, 'triangle', 0.08);
      } else {
        chord([440, 349, 294], 0.13, 0.32, 0.13, 'triangle', 0.08);
      }
    },
    fanfare: function () {
      chord([392, 523, 659, 784], 0.11, 0.6, 0.2, 'triangle', 0.05);
      chord([523, 659, 784, 1047, 1319], 0.08, 0.8, 0.16, 'sine', 0.55);
      chord([196, 261, 329], 0, 1.0, 0.1, 'sawtooth', 0.55);
    },
    ui: function () {
      tone({ f: 760, to: 620, dur: 0.045, type: 'triangle', vol: 0.14 });
    },
    fail: function () {
      tone({ f: 220, to: 160, dur: 0.14, type: 'square', vol: 0.08 });
    }
  };
  return api;
})();
