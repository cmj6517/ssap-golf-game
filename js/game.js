/*
 * 버디 랩 9홀 — 모바일·PC 원터치 스크린골프
 * 순수 HTML5 Canvas + Web Audio. 외부 라이브러리 없음.
 */
(function () {
  'use strict';

  // =========================================================================
  // 0. 유틸 & 상수
  // =========================================================================
  const TAU = Math.PI * 2;
  const G = 9.81;
  const CUP_R = 0.42;          // 관대한 컵 반경(m)
  const CUP_SPEED = 4.2;       // 이 속도 이하로 컵에 들어오면 홀인(m/s)
  const WIND_K = 0.26;         // 바람 1 m/s당 가속도
  const H_VIS = 0.55;          // 공 높이(z m) → 화면 세로 오프셋 배율
  const N_HOLES = 9;

  const STORE = {
    best: 'birdielab_best_v1',
    round: 'birdielab_round_v1',
    mute: 'birdielab_mute_v1',
    hint: 'birdielab_hint_v1'
  };

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rad = (d) => d * Math.PI / 180;
  const hypot = Math.hypot;
  const $ = (id) => document.getElementById(id);

  function seededRand(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // =========================================================================
  // 1. 클럽 & 라이 & 물리 상수
  // =========================================================================
  const CLUBS = {
    W1: { id: 'W1', badge: 'W1', name: '드라이버', carry: 212, roll: 26, launchDeg: 15 },
    I7: { id: 'I7', badge: '7I', name: '아이언', carry: 140, roll: 11, launchDeg: 27 },
    PW: { id: 'PW', badge: 'PW', name: '웨지', carry: 86, roll: 4.5, launchDeg: 40 },
    PT: { id: 'PT', badge: 'PT', name: '퍼터', carry: 0, roll: 0, launchDeg: 0 }
  };
  const CLUB_ORDER = ['W1', 'I7', 'PW', 'PT'];

  const LIE_FACTORS = {
    fairway: { carry: 1.0, roll: 1.0, label: '페어웨이' },
    green: { carry: 1.0, roll: 1.5, label: '그린' },
    rough: { carry: 0.78, roll: 0.4, label: '러프' },
    bunker: { carry: 0.58, roll: 0.15, label: '벙커' }
  };
  const SURF_DECEL = { fairway: 2.6, green: 1.55, rough: 6.0, bunker: 9.0 };

  const KIND_LABEL = {
    ace: '홀인원!', albatross: '앨버트로스!', eagle: '이글!', birdie: '버디!',
    par: '파!', bogey: '보기', double: '더블 보기', triple: '트리플 보기', worse: '스코어'
  };

  function scoreKind(st, par) {
    if (st === 1) return 'ace';
    const d = st - par;
    if (d <= -3) return 'albatross';
    if (d === -2) return 'eagle';
    if (d === -1) return 'birdie';
    if (d === 0) return 'par';
    if (d === 1) return 'bogey';
    if (d === 2) return 'double';
    if (d === 3) return 'triple';
    return 'worse';
  }
  function fmtToPar(v) { return v === 0 ? 'E' : (v > 0 ? '+' + v : String(v)); }

  // =========================================================================
  // 2. 코스 만들기
  // =========================================================================
  function fsv(f, s) { return { x: s, y: -f }; }

  function resampleNodes(nodes, step) {
    const out = [];
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i], b = nodes[i + 1];
      const L = hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(1, Math.ceil(L / step));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        out.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t) });
      }
    }
    const last = nodes[nodes.length - 1];
    out.push({ x: last.x, y: last.y, w: last.w });
    return out;
  }

  function ribbonPolygon(dense) {
    const n = dense.length, L = [], R = [];
    for (let i = 0; i < n; i++) {
      const p0 = dense[Math.max(0, i - 1)], p1 = dense[Math.min(n - 1, i + 1)];
      let dx = p1.x - p0.x, dy = p1.y - p0.y;
      const l = hypot(dx, dy) || 1;
      const nx = -dy / l, ny = dx / l, hw = dense[i].w / 2;
      L.push({ x: dense[i].x + nx * hw, y: dense[i].y + ny * hw });
      R.push({ x: dense[i].x - nx * hw, y: dense[i].y - ny * hw });
    }
    const path = new Path2D();
    path.moveTo(L[0].x, L[0].y);
    for (let i = 1; i < n; i++) path.lineTo(L[i].x, L[i].y);
    for (let i = n - 1; i >= 0; i--) path.lineTo(R[i].x, R[i].y);
    path.closePath();
    return path;
  }

  function buildHole(def, idx) {
    const tee = { x: 0, y: 0 };
    const cup = fsv(def.cup.f, def.cup.s);
    const green = { x: def.green.s, y: -def.green.f, r: def.green.r };
    const nodes = def.fairway.map((a) => ({ x: a[1], y: -a[0], w: a[2] }));
    const dense = resampleNodes(nodes, 4);
    const poly = ribbonPolygon(dense);

    const bunkers = def.bunkers.map((b, bi) => {
      const rnd = seededRand(idx * 97 + bi * 13 + 5);
      const specks = [];
      for (let k = 0; k < 26; k++) {
        const rr = Math.sqrt(rnd()), aa = rnd() * TAU;
        specks.push([Math.cos(aa) * rr * 0.86, Math.sin(aa) * rr * 0.86, 0.16 + rnd() * 0.26, rnd() > 0.62]);
      }
      return { x: b[1], y: -b[0], rx: b[2], ry: b[3], rot: rad(b[4] || 0), specks };
    });

    const water = def.water.map((w, wi) => {
      const rnd = seededRand(idx * 131 + wi * 29 + 7);
      const sparkles = [];
      for (let k = 0; k < 14; k++) {
        const rr = Math.sqrt(rnd()) * 0.78, aa = rnd() * TAU;
        sparkles.push([Math.cos(aa) * rr, Math.sin(aa) * rr, rnd() * TAU, rnd()]);
      }
      return { x: w[1], y: -w[0], rx: w[2], ry: w[3], rot: rad(w[4] || 0), sparkles };
    });

    const trees = def.trees.map((t, ti) => {
      const rnd = seededRand(idx * 53 + ti * 7 + 3);
      const r = t[2];
      const a1 = rnd() * TAU, a2 = a1 + 2.2 + rnd();
      return {
        x: t[1], y: -t[0], r,
        crown: [[Math.cos(a1) * r * 0.42, Math.sin(a1) * r * 0.42, r * 0.72], [Math.cos(a2) * r * 0.38, Math.sin(a2) * r * 0.38, r * 0.66]]
      };
    });

    // 미니맵 경계
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const bb = (x, y, p) => { minX = Math.min(minX, x - p); maxX = Math.max(maxX, x + p); minY = Math.min(minY, y - p); maxY = Math.max(maxY, y + p); };
    bb(tee.x, tee.y, 8); bb(cup.x, cup.y, 8); bb(green.x, green.y, green.r + 4);
    dense.forEach((p) => bb(p.x, p.y, p.w / 2 + 3));
    bunkers.forEach((b) => bb(b.x, b.y, Math.max(b.rx, b.ry) + 2));
    water.forEach((w) => bb(w.x, w.y, Math.max(w.rx, w.ry) + 2));

    const length = hypot(cup.x - tee.x, cup.y - tee.y);
    const wa = rad(def.wind.angle);
    return {
      num: idx + 1, idx, name: def.name, par: def.par, tee, cup, green,
      nodes, dense, fairwayPoly: poly, bunkers, water, trees,
      slope: def.slope, wind: def.wind,
      windVec: { x: def.wind.speed * Math.cos(wa), y: def.wind.speed * Math.sin(wa) },
      length, axis: Math.atan2(cup.y - tee.y, cup.x - tee.x),
      bounds: { minX, maxX, minY, maxY }
    };
  }

  const HOLES = window.BIRDIE_HOLES.map((d, i) => buildHole(d, i));

  // =========================================================================
  // 3. 지형 판정
  // =========================================================================
  function inEllipse(px, py, e) {
    const dx = px - e.x, dy = py - e.y;
    const c = Math.cos(e.rot), s = Math.sin(e.rot);
    const lx = dx * c + dy * s, ly = -dx * s + dy * c;
    return (lx * lx) / (e.rx * e.rx) + (ly * ly) / (e.ry * e.ry) <= 1;
  }
  function inWater(x, y, hole) {
    // 그린(아일랜드 그린) 위는 물로 치지 않음
    const g = hole.green;
    if (hypot(x - g.x, y - g.y) <= g.r) return false;
    for (let i = 0; i < hole.water.length; i++) if (inEllipse(x, y, hole.water[i])) return true;
    return false;
  }
  function inFairway(x, y, hole) {
    const d = hole.dense;
    for (let i = 0; i < d.length - 1; i++) {
      const a = d[i], b = d[i + 1];
      const abx = b.x - a.x, aby = b.y - a.y;
      const len2 = abx * abx + aby * aby || 1;
      let t = ((x - a.x) * abx + (y - a.y) * aby) / len2;
      t = clamp(t, 0, 1);
      const px = a.x + abx * t, py = a.y + aby * t;
      const hw = lerp(a.w, b.w, t) / 2;
      if (hypot(x - px, y - py) <= hw) return true;
    }
    return false;
  }
  function lieAt(x, y, hole) {
    const g = hole.green;
    if (hypot(x - g.x, y - g.y) <= g.r) return 'green';
    for (let i = 0; i < hole.bunkers.length; i++) if (inEllipse(x, y, hole.bunkers[i])) return 'bunker';
    if (inFairway(x, y, hole)) return 'fairway';
    return 'rough';
  }

  // =========================================================================
  // 4. 샷 시뮬레이션 (미리보기와 실제 샷이 같은 함수를 씀 → 결정적)
  // =========================================================================
  function simulateShot(hole, start, lie, clubId, dir, power) {
    const club = CLUBS[clubId];
    const p = clamp(power, 0.03, 1);
    const dt = 1 / 90;
    const res = {
      holed: false, water: false, lip: false, trees: 0,
      carry: 0, rollDist: 0, total: 0, final: null, surface: null,
      landPoint: null, events: [], samples: []
    };
    const samples = res.samples, events = res.events;
    let x = start.x, y = start.y, z = 0, t = 0;
    let rvx = 0, rvy = 0;
    let hopCount = 0, hopDur = 0.3, hopH = 0, hopIndex = 0, hopT = 0;

    const push = (zz) => samples.push({ t, x, y, z: zz == null ? z : zz });
    const finish = () => {
      res.final = { x, y };
      if (!res.surface) res.surface = lieAt(x, y, hole);
      res.total = Math.round((res.carry + res.rollDist) * 10) / 10;
      return res;
    };

    function roll() {
      let tRoll = 0, lipDone = false;
      while (true) {
        t += dt; tRoll += dt;
        const surf = lieAt(x, y, hole);
        if (surf === 'green') { rvx += hole.slope.x * dt; rvy += hole.slope.y * dt; }
        let spd = hypot(rvx, rvy);
        const dec = SURF_DECEL[surf] || 2.6;
        if (spd <= 0.22 || spd <= dec * dt) break;
        const ns = Math.max(0, spd - dec * dt);
        rvx = rvx / spd * ns; rvy = rvy / spd * ns;
        const stepX = rvx * dt, stepY = rvy * dt;
        x += stepX; y += stepY;
        res.rollDist += hypot(stepX, stepY);

        // 바운드(시각용)
        let zNow = 0;
        if (hopIndex < hopCount) {
          const amp = hopH * Math.pow(0.55, hopIndex);
          const u = hopT / hopDur;
          zNow = 4 * amp * u * (1 - u);
          hopT += dt;
          if (hopT >= hopDur) {
            hopT = 0; hopIndex++;
            if (hopIndex < hopCount) events.push({ t, type: 'bounce' });
          }
        }

        // 컵 체크
        const dc = hypot(x - hole.cup.x, y - hole.cup.y);
        if (dc < CUP_R) {
          if (spd < CUP_SPEED) {
            res.holed = true; res.surface = 'green';
            x = hole.cup.x; y = hole.cup.y;
            events.push({ t, type: 'holed', x, y });
            push(0);
            return finish();
          } else if (!lipDone) {
            lipDone = true; res.lip = true;
            const nx = (x - hole.cup.x) / (dc || 1), ny = (y - hole.cup.y) / (dc || 1);
            const cross = rvx * ny - rvy * nx;
            const sgn = cross >= 0 ? 1 : -1;
            rvx = rvx * 0.5 + (-ny * sgn) * 2.1;
            rvy = rvy * 0.5 + (nx * sgn) * 2.1;
            x = hole.cup.x + nx * (CUP_R + 0.06);
            y = hole.cup.y + ny * (CUP_R + 0.06);
            events.push({ t, type: 'lip', x, y });
          }
        }

        // 물
        if (inWater(x, y, hole)) {
          res.water = true; res.surface = 'water';
          events.push({ t, type: 'water', x, y });
          push(0);
          return finish();
        }

        // 나무 줄기 (지면)
        for (let ti = 0; ti < hole.trees.length; ti++) {
          const tr = hole.trees[ti];
          const dx = x - tr.x, dy = y - tr.y, d = hypot(dx, dy);
          if (d < 1.25) {
            const nx = dx / (d || 1), ny = dy / (d || 1);
            const dot = rvx * nx + rvy * ny;
            if (dot < 0) { rvx = (rvx - 2 * dot * nx) * 0.35; rvy = (rvy - 2 * dot * ny) * 0.35; }
            x = tr.x + nx * 1.3; y = tr.y + ny * 1.3;
            res.trees++;
            events.push({ t, type: 'tree', x, y, big: false });
            break;
          }
        }

        push(zNow);
        if (tRoll > 25) break;
      }
      z = 0;
      res.surface = lieAt(x, y, hole);
      events.push({ t, type: 'stop', x, y, surface: res.surface });
      push(0);
      return finish();
    }

    push(0);
    events.push({ t: 0, type: 'hit', club: clubId });

    // ---- 퍼터: 굴리기만
    if (clubId === 'PT') {
      const dCup = hypot(hole.cup.x - x, hole.cup.y - y);
      const maxD = clamp(dCup * 1.6 + 6, 14, 58);
      const dec = SURF_DECEL[lie] || 1.55;
      const v0 = Math.sqrt(2 * dec * maxD) * p;
      rvx = Math.cos(dir) * v0; rvy = Math.sin(dir) * v0;
      return roll();
    }

    // ---- 플라이
    const carryCalm = club.carry * LIE_FACTORS[lie].carry * p;
    const theta = rad(club.launchDeg + (lie === 'bunker' ? 9 : 0));
    const vh = Math.sqrt(carryCalm * G / (2 * Math.tan(theta)));
    let vz = vh * Math.tan(theta);
    let vx = vh * Math.cos(dir), vy = vh * Math.sin(dir);
    const wax = hole.windVec.x * WIND_K, way = hole.windVec.y * WIND_K;

    let flying = true;
    while (flying) {
      t += dt;
      vx += wax * dt; vy += way * dt;
      x += vx * dt; y += vy * dt;
      vz -= G * dt; z += vz * dt;

      if (z < 7.5) {
        for (let ti = 0; ti < hole.trees.length; ti++) {
          const tr = hole.trees[ti];
          const dx = x - tr.x, dy = y - tr.y, d = hypot(dx, dy);
          if (d < 1.05) {
            const nx = dx / (d || 1), ny = dy / (d || 1);
            const dot = vx * nx + vy * ny;
            if (dot < 0) { vx = (vx - 2 * dot * nx) * 0.42; vy = (vy - 2 * dot * ny) * 0.42; }
            x = tr.x + nx * 1.2; y = tr.y + ny * 1.2;
            vz *= 0.55; res.trees++;
            events.push({ t, type: 'tree', x, y, big: true });
            break;
          } else if (z < 4.4 && d < tr.r * 0.82) {
            const nx = dx / (d || 1), ny = dy / (d || 1);
            const dot = vx * nx + vy * ny;
            if (dot < 0) { vx = (vx - 1.35 * dot * nx) * 0.72; vy = (vy - 1.35 * dot * ny) * 0.72; }
            vz *= 0.8; res.trees++;
            events.push({ t, type: 'tree', x, y, big: false });
            break;
          }
        }
      }
      if (z <= 0) { z = 0; flying = false; }
      if (t > 25) { z = 0; flying = false; }
      push(z);
    }

    res.carry = hypot(x - start.x, y - start.y);
    const landSurf = lieAt(x, y, hole);
    res.landPoint = { x, y };
    events.push({ t, type: 'land', x, y, surface: landSurf });

    if (inWater(x, y, hole)) {
      res.water = true; res.surface = 'water';
      events.push({ t, type: 'water', x, y });
      push(0);
      return finish();
    }
    if (hypot(x - hole.cup.x, y - hole.cup.y) < 0.6) {
      x = hole.cup.x; y = hole.cup.y;
      res.holed = true; res.surface = 'green';
      events.push({ t, type: 'holed', x, y });
      push(0);
      return finish();
    }

    // ---- 착지 후 굴리기
    const landMul = { green: 1.55, fairway: 1.0, rough: 0.45, bunker: 0.2 }[landSurf] || 1;
    const Droll = Math.max(0.15, club.roll * p * LIE_FACTORS[lie].roll * landMul);
    const dec0 = SURF_DECEL[landSurf] || 2.6;
    const speed = Math.sqrt(2 * dec0 * Droll);
    const sp0 = hypot(vx, vy) || 1;
    rvx = vx / sp0 * speed; rvy = vy / sp0 * speed;
    hopCount = landSurf === 'green' ? 1 : (landSurf === 'bunker' ? 0 : 2);
    hopH = 0.35 + 0.55 * p;
    hopIndex = 0; hopT = 0;
    if (hopCount > 0) events.push({ t, type: 'bounce' });
    return roll();
  }

  // =========================================================================
  // 5. 상태
  // =========================================================================
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const view = { w: 960, h: 600, dpr: 1 };

  const state = {
    screen: 'home',          // home | play | result
    mode: 'round',           // round | practice
    holeIndex: 0,
    hole: null,
    strokes: new Array(N_HOLES).fill(null),
    currentStrokes: 0,
    ball: { x: 0, y: 0 },
    lie: 'fairway',
    lastShotPos: { x: 0, y: 0 },
    club: 'W1',
    recommended: 'W1',
    clubManual: false,
    phase: 'aim',            // aim | flight | celebrate
    shot: null,
    drag: null,
    cam: { x: 0, y: 0, scale: 4 },
    muted: false,
    hintDone: false,
    roundDone: false,
    bannerTimer: null,
    holedAt: 0,
    speed: 1                 // 재생 배속(테스트용, 기본 1)
  };

  const TOTAL_LEN = HOLES.reduce((a, h) => a + Math.round(h.length), 0); // 홀 표시 거리 합 (2,798m)
  const TOTAL_PAR = HOLES.reduce((a, h) => a + h.par, 0);

  // =========================================================================
  // 6. 저장소
  // =========================================================================
  function getBest() {
    try {
      const b = JSON.parse(localStorage.getItem(STORE.best) || 'null');
      if (b && typeof b.toPar === 'number' && typeof b.total === 'number') return b;
    } catch (e) {}
    return null;
  }
  function saveBestIfBetter(toPar, total) {
    const prev = getBest();
    const today = new Date();
    const date = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    if (!prev || toPar < prev.toPar || (toPar === prev.toPar && total < prev.total)) {
      const rec = { toPar, total, date };
      try { localStorage.setItem(STORE.best, JSON.stringify(rec)); } catch (e) {}
      return { isNew: true, hadPrev: !!prev, rec };
    }
    return { isNew: false, hadPrev: true, rec: prev };
  }
  function saveRound() {
    if (state.mode !== 'round' || state.roundDone || state.screen === 'result') return;
    try {
      localStorage.setItem(STORE.round, JSON.stringify({
        v: 1, holeIndex: state.holeIndex, strokes: state.strokes.slice(),
        currentStrokes: state.currentStrokes,
        ball: state.ball, lastShotPos: state.lastShotPos, lie: state.lie,
        phase: state.phase === 'celebrate' ? 'celebrate' : 'aim',
        ts: Date.now()
      }));
    } catch (e) {}
  }
  function readSave() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE.round) || 'null');
      if (!s || typeof s.holeIndex !== 'number' || s.holeIndex < 0 || s.holeIndex > 8) return null;
      if (!Array.isArray(s.strokes) || s.strokes.length !== N_HOLES) return null;
      if (Date.now() - (s.ts || 0) > 30 * 864e5) return null;
      if (!s.ball || !isFinite(s.ball.x) || !isFinite(s.ball.y)) return null;
      return s;
    } catch (e) { return null; }
  }
  function clearSave() { try { localStorage.removeItem(STORE.round); } catch (e) {} }

  // =========================================================================
  // 7. 게임 흐름
  // =========================================================================
  function roundSummary() {
    // 완료된 홀만 합산 (진행 중인 홀은 '타수'로 따로 보여 줌)
    let strokes = 0, par = 0;
    for (let i = 0; i < N_HOLES; i++) {
      if (state.mode === 'practice' && i !== state.holeIndex) continue;
      const s = state.strokes[i];
      if (s != null) { strokes += s; par += HOLES[i].par; }
    }
    return { strokes, par, toPar: strokes - par };
  }

  function autoClubFor(hole, ball, lie) {
    const d = hypot(hole.cup.x - ball.x, hole.cup.y - ball.y);
    if (lie === 'green') return 'PT';
    const eff = d / LIE_FACTORS[lie].carry;
    if (eff <= 90) return 'PW';
    if (eff <= 150) return 'I7';
    return 'W1';
  }

  function setRecommended() {
    state.recommended = autoClubFor(state.hole, state.ball, state.lie);
    if (!state.clubManual) state.club = state.recommended;
  }

  function loadHole(i) {
    const h = HOLES[i];
    state.holeIndex = i;
    state.hole = h;
    state.ball = { x: h.tee.x, y: h.tee.y };
    state.lastShotPos = { x: h.tee.x, y: h.tee.y };
    state.lie = lieAt(h.tee.x, h.tee.y, h);
    state.currentStrokes = 0;
    state.phase = 'aim';
    state.shot = null;
    state.drag = null;
    state.clubManual = false;
    state.holedAt = 0;
    // 미리보기 스트로크가 없는 새 홀: 그린 첫 위치는 항상 페어웨이
    if (state.lie === 'green') state.lie = 'fairway';
    hideBanner();
    setRecommended();
    snapCam();
    updateHUD();
    showHoleIntro(h);
    renderScorecardIfOpen();
    maybeShowDragHint();
  }

  function startRound() {
    window.BirdieAudio.unlock();
    state.mode = 'round';
    state.strokes = new Array(N_HOLES).fill(null);
    state.roundDone = false;
    state.screen = 'play';
    document.body.classList.remove('home-mode');
    closeScorecard();
    hideResult();
    loadHole(0);
    saveRound();
    updateHUD();
  }

  function startPractice(i) {
    window.BirdieAudio.unlock();
    state.mode = 'practice';
    state.strokes = new Array(N_HOLES).fill(null);
    state.roundDone = false;
    state.screen = 'play';
    state.bannerTimer && clearTimeout(state.bannerTimer);
    document.body.classList.remove('home-mode');
    closeScorecard();
    hideResult();
    loadHole(clamp(i | 0, 0, N_HOLES - 1));
  }

  function goHome() {
    window.BirdieAudio.unlock();
    if (state.mode === 'round' && state.screen === 'play' && !state.roundDone) saveRound();
    state.bannerTimer && clearTimeout(state.bannerTimer);
    hideBanner();
    closeScorecard();
    hideResult();
    state.drag = null;
    state.phase = 'aim';
    state.shot = null;
    state.screen = 'home';
    state.hole = HOLES[0];
    document.body.classList.add('home-mode');
    refreshHome();
    snapCam();
  }

  function resumeRound() {
    const s = readSave();
    if (!s) { startRound(); return; }
    window.BirdieAudio.unlock();
    state.mode = 'round';
    state.roundDone = false;
    state.strokes = s.strokes.slice();
    state.currentStrokes = s.currentStrokes || 0;
    state.lastShotPos = s.lastShotPos || { x: 0, y: 0 };
    state.ball = s.ball;
    state.lie = s.lie || 'fairway';
    state.screen = 'play';
    document.body.classList.remove('home-mode');
    closeScorecard();
    hideResult();
    if (s.phase === 'celebrate' && state.strokes[s.holeIndex] != null) {
      if (s.holeIndex < N_HOLES - 1) { loadHole(s.holeIndex + 1); saveRound(); }
      else { state.holeIndex = s.holeIndex; state.hole = HOLES[s.holeIndex]; showResult(); }
    } else {
      state.holeIndex = s.holeIndex;
      state.hole = HOLES[s.holeIndex];
      state.phase = 'aim';
      state.shot = null;
      state.clubManual = false;
      hideBanner();
      setRecommended();
      snapCam();
      updateHUD();
      showHoleIntro(state.hole);
      renderScorecardIfOpen();
      maybeShowDragHint();
    }
  }

  function fireShot(dir, power) {
    if (state.phase !== 'aim' || state.screen !== 'play') return false;
    const res = simulateShot(state.hole, state.ball, state.lie, state.club, dir, power);
    state.currentStrokes += 1;
    state.lastShotPos = { x: state.ball.x, y: state.ball.y };
    state.shot = { res, t: 0, mi: 0, ei: 0 };
    state.phase = 'flight';
    state.drag = null;
    if (!state.hintDone) {
      state.hintDone = true;
      try { localStorage.setItem(STORE.hint, '1'); } catch (e) {}
    }
    hideDragHint();
    updateHUD();
    return true;
  }

  function finalizeShot() {
    const sh = state.shot;
    if (!sh) return;
    const res = sh.res;
    const h = state.hole;
    state.shot = null;

    if (res.holed) {
      state.ball = { x: h.cup.x, y: h.cup.y };
      state.lie = 'green';
      state.phase = 'celebrate';
      state.holedAt = performance.now();
      onHoleHoled();
    } else if (res.water) {
      state.currentStrokes += 1; // 벌타
      state.ball = { x: state.lastShotPos.x, y: state.lastShotPos.y };
      state.lie = lieAt(state.ball.x, state.ball.y, h);
      state.phase = 'aim';
      state.clubManual = false;
      setRecommended();
      toast('💧 워터 해저드! +1타 · 이전 위치에서 다시', 2600);
      updateHUD();
      saveRound();
    } else {
      state.ball = { x: res.final.x, y: res.final.y };
      state.lie = res.surface;
      state.phase = 'aim';
      state.clubManual = false;
      setRecommended();
      updateHUD();
      saveRound();
      if (state.lie === 'bunker') toast('모래 벙커! PW로 빠져나오세요', 1700);
      else if (state.lie === 'rough') { /* 조용히 */ }
    }
  }

  function onHoleHoled() {
    const h = state.hole;
    state.strokes[state.holeIndex] = state.currentStrokes;
    const kind = scoreKind(state.currentStrokes, h.par);
    const diff = state.currentStrokes - h.par;
    spawn(h.cup.x, h.cup.y, 46, { colors: ['#ffd666', '#ff7b7b', '#7de2a0', '#7ec8ff', '#ffffff'], speed: 7, g: 4.5, r: 0.5, life: 1.3, shape: 'leaf' });
    showBanner(kind, state.currentStrokes, h, diff);
    window.BirdieAudio.score(kind);
    updateHUD();
    renderScorecardIfOpen();

    state.bannerTimer && clearTimeout(state.bannerTimer);
    if (state.mode === 'round') {
      saveRound();
      if (state.holeIndex < N_HOLES - 1) {
        setBannerActions([{ label: '다음 홀 →', cls: 'primary', fn: nextHole }]);
        state.bannerTimer = setTimeout(function () {
          if (state.phase === 'celebrate' && state.screen === 'play' && $('scorecard-modal').hidden && $('result').hidden) nextHole();
        }, 3800);
      } else {
        setBannerActions([{ label: '결과 보기 →', cls: 'primary', fn: showResult }]);
      }
    } else {
      setBannerActions([
        { label: '다음 홀 →', cls: 'primary', fn: function () { startPractice(Math.min(N_HOLES - 1, state.holeIndex + 1)); } },
        { label: '다시 치기', cls: 'ghost', fn: function () { state.strokes[state.holeIndex] = null; loadHole(state.holeIndex); } },
        { label: '홈으로', cls: 'ghost', fn: goHome }
      ]);
    }
  }

  function nextHole() {
    if (state.bannerTimer) { clearTimeout(state.bannerTimer); state.bannerTimer = null; }
    hideBanner();
    if (state.mode === 'round') {
      if (state.holeIndex < N_HOLES - 1) {
        loadHole(state.holeIndex + 1);
        saveRound();
      } else {
        showResult();
      }
    } else {
      startPractice(Math.min(N_HOLES - 1, state.holeIndex + 1));
    }
  }

  function showResult() {
    if (state.bannerTimer) { clearTimeout(state.bannerTimer); state.bannerTimer = null; }
    hideBanner();
    state.roundDone = true;
    state.screen = 'result';
    state.phase = 'aim';
    state.drag = null;
    const total = state.strokes.reduce((a, s) => a + (s || 0), 0);
    const toPar = total - TOTAL_PAR;
    const bestRes = saveBestIfBetter(toPar, total);
    clearSave();

    $('res-score').textContent = fmtToPar(toPar);
    $('res-score').dataset.sign = toPar < 0 ? 'neg' : toPar > 0 ? 'pos' : 'even';
    $('res-sub').textContent = total + '타 · PAR ' + TOTAL_PAR;
    let bestTxt;
    if (bestRes.isNew && !bestRes.hadPrev) bestTxt = '🏆 첫 베스트 기록 등록!';
    else if (bestRes.isNew) bestTxt = '🏆 새로운 베스트! (' + fmtToPar(bestRes.rec.toPar) + ' · ' + bestRes.rec.total + '타)';
    else bestTxt = '베스트: ' + fmtToPar(bestRes.rec.toPar) + ' · ' + bestRes.rec.total + '타 (' + bestRes.rec.date + ')';
    $('res-best').textContent = bestTxt;

    let cells = '';
    for (let i = 0; i < N_HOLES; i++) {
      const h = HOLES[i];
      const s = state.strokes[i] || 0;
      const d = s - h.par;
      cells += '<div class="rh' + (d < 0 ? ' under' : d > 0 ? ' over' : '') + '"><b>' + (i + 1) + '</b><span>PAR ' + h.par + '</span><em>' + s + '</em></div>';
    }
    $('res-holes').innerHTML = cells;

    $('result').hidden = false;
    window.BirdieAudio.fanfare();
    updateHUD();
  }

  // =========================================================================
  // 8. HUD / 오버레이 DOM
  // =========================================================================
  const windArrow = $('wind-arrow');

  function buildClubBar() {
    const wrap = $('clubs');
    wrap.innerHTML = '';
    CLUB_ORDER.forEach(function (id) {
      const c = CLUBS[id];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'club';
      b.dataset.club = id;
      b.setAttribute('aria-label', c.name + ' ' + id);
      b.innerHTML = '<span class="club-badge">' + c.badge + '</span><span class="club-name">' + c.name + '</span><span class="club-dist">' + (id === 'PT' ? '퍼팅' : c.carry + 'm') + '</span>';
      b.addEventListener('click', function () { selectClub(id, true); });
      wrap.appendChild(b);
    });
  }

  function refreshClubBar() {
    document.querySelectorAll('.club').forEach(function (b) {
      const id = b.dataset.club;
      b.classList.toggle('selected', id === state.club);
      b.classList.toggle('recommended', id === state.recommended);
      b.setAttribute('aria-pressed', id === state.club ? 'true' : 'false');
    });
  }

  function updateHUD() {
    const h = state.hole;
    if (!h) return;
    $('hud-hole').textContent = h.num + '번홀';
    $('hud-par').textContent = 'PAR ' + h.par;
    $('hud-hole-name').textContent = h.name;
    const d = hypot(h.cup.x - state.ball.x, h.cup.y - state.ball.y);
    $('hud-dist').textContent = state.phase === 'celebrate' ? '0' : String(Math.round(d));
    const lieEl = $('hud-lie');
    const st = state.phase === 'celebrate' ? state.strokes[state.holeIndex] : state.currentStrokes;
    if (state.phase === 'celebrate') { lieEl.innerHTML = '홀아웃 🎉 <b>' + st + '타</b>'; lieEl.dataset.lie = 'green'; }
    else { lieEl.innerHTML = '라이 · ' + LIE_FACTORS[state.lie].label + (st > 0 ? ' <b>' + st + '타</b>' : ''); lieEl.dataset.lie = state.lie; }
    $('wind-text').textContent = h.wind.speed.toFixed(1);
    windArrow.style.transform = 'rotate(' + h.wind.angle + 'deg)';
    const s = roundSummary();
    const tp = $('hud-topar');
    tp.textContent = fmtToPar(s.toPar);
    tp.dataset.sign = s.toPar < 0 ? 'neg' : s.toPar > 0 ? 'pos' : 'even';
    refreshClubBar();
  }

  function buildHoleGrid() {
    const grid = $('hole-grid');
    grid.innerHTML = '';
    HOLES.forEach(function (h, i) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hole-card';
      b.dataset.hole = i;
      b.setAttribute('aria-label', (i + 1) + '번홀 연습 ' + h.name + ' PAR ' + h.par);
      b.innerHTML = '<span class="hc-num">' + h.num + '</span><span class="hc-par">PAR ' + h.par + '</span><span class="hc-len">' + Math.round(h.length) + 'm</span><span class="hc-name">' + h.name + '</span>';
      b.addEventListener('click', function () { startPractice(i); });
      grid.appendChild(b);
    });
  }

  function refreshHome() {
    const best = getBest();
    $('best-pill').innerHTML = best
      ? '🏆 베스트 9홀 <b>' + fmtToPar(best.toPar) + '</b> · ' + best.total + '타 <span class="date">' + best.date + '</span>'
      : '🏆 아직 기록이 없어요 — 첫 9홀에 도전해 보세요';
    $('round-summary').textContent = 'PAR ' + TOTAL_PAR + ' · ' + TOTAL_LEN.toLocaleString() + 'm · 9홀';
    const sv = readSave();
    const rb = $('btn-resume');
    if (sv) {
      let st = 0, par = 0;
      for (let i = 0; i < N_HOLES; i++) { const v = sv.strokes[i]; if (v != null) { st += v; par += HOLES[i].par; } }
      if (sv.phase !== 'celebrate' && sv.currentStrokes > 0) { st += sv.currentStrokes; par += HOLES[sv.holeIndex].par; }
      rb.hidden = false;
      rb.innerHTML = '이어하기 <small>' + (sv.holeIndex + 1) + '번 홀 · ' + fmtToPar(st - par) + '</small>';
    } else {
      rb.hidden = true;
    }
  }

  function selectClub(id, manual) {
    if (!CLUBS[id]) return;
    if (state.phase !== 'aim') return;
    state.club = id;
    state.clubManual = !!manual;
    window.BirdieAudio.ui();
    updateHUD();
  }

  function toggleMute() {
    state.muted = !state.muted;
    window.BirdieAudio.setMuted(state.muted);
    try { localStorage.setItem(STORE.mute, state.muted ? '1' : '0'); } catch (e) {}
    const b = $('btn-mute');
    b.textContent = state.muted ? '🔇' : '🔊';
    b.setAttribute('aria-pressed', state.muted ? 'true' : 'false');
    b.setAttribute('aria-label', state.muted ? '소리 켜기' : '소리 끄기');
    if (!state.muted) window.BirdieAudio.ui();
  }

  let toastTimer = null;
  function toast(msg, ms) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, ms || 2000);
  }

  let introTimer = null;
  function showHoleIntro(h) {
    const el = $('hole-intro');
    el.innerHTML = '<span class="hi-num">HOLE ' + h.num + '</span><span class="hi-sep">·</span><span>PAR ' + h.par + '</span><span class="hi-sep">·</span><span>' + Math.round(h.length) + 'm</span><span class="hi-name">' + h.name + '</span>';
    el.classList.remove('show');
    // reflow로 애니메이션 재시작
    void el.offsetWidth;
    el.classList.add('show');
    if (introTimer) clearTimeout(introTimer);
    introTimer = setTimeout(function () { el.classList.remove('show'); }, 2300);
  }

  function maybeShowDragHint() {
    const el = $('drag-hint');
    if (!state.hintDone && state.screen === 'play') el.classList.add('show');
    else el.classList.remove('show');
  }
  function hideDragHint() { $('drag-hint').classList.remove('show'); }

  function showBanner(kind, strokes, h, diff) {
    const b = $('banner');
    $('banner-main').textContent = KIND_LABEL[kind] || '스코어';
    $('banner-sub').textContent = strokes + '타 · PAR ' + h.par + ' · ' + (diff === 0 ? '이븐' : fmtToPar(diff));
    b.dataset.kind = kind;
    b.classList.remove('show');
    void b.offsetWidth;
    b.classList.add('show');
    $('banner-actions').innerHTML = '';
  }
  function setBannerActions(list) {
    const wrap = $('banner-actions');
    wrap.innerHTML = '';
    list.forEach(function (a) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn ' + (a.cls || 'primary') + ' small';
      btn.textContent = a.label;
      btn.addEventListener('click', function () { window.BirdieAudio.ui(); a.fn(); });
      wrap.appendChild(btn);
    });
  }
  function hideBanner() { $('banner').classList.remove('show'); $('banner-actions').innerHTML = ''; }

  // ---------- 스코어카드
  function openScorecard() {
    if (state.screen !== 'play') return;
    renderScorecard();
    $('scorecard-modal').hidden = false;
    window.BirdieAudio.ui();
  }
  function closeScorecard() { const m = $('scorecard-modal'); if (m) m.hidden = true; }
  function renderScorecardIfOpen() { if (!$('scorecard-modal').hidden) renderScorecard(); }

  function renderScorecard() {
    const cur = state.screen === 'play' ? state.holeIndex : -1;
    let head = '<tr><th class="h">홀</th>';
    for (let i = 0; i < N_HOLES; i++) head += '<th class="' + (i === cur ? 'cur' : '') + '">' + (i + 1) + '</th>';
    head += '<th class="tot">합계</th></tr>';

    let parRow = '<tr><td class="h">PAR</td>';
    HOLES.forEach(function (h, i) { parRow += '<td class="' + (i === cur ? 'cur' : '') + '">' + h.par + '</td>'; });
    parRow += '<td class="tot">' + TOTAL_PAR + '</td></tr>';

    let stRow = '<tr><td class="h">타수</td>', diffRow = '<tr><td class="h">+/−</td>';
    let sum = 0, sumPar = 0, played = 0;
    for (let i = 0; i < N_HOLES; i++) {
      let v = state.strokes[i];
      const done = v != null;
      const isCur = i === state.holeIndex;
      if (state.mode === 'practice' && !isCur) v = null;
      if (v == null && isCur && state.currentStrokes > 0 && state.phase === 'aim') v = state.currentStrokes;
      const d = done ? v - HOLES[i].par : null;
      const cls = (isCur ? 'cur ' : '') + (d != null && d < 0 ? 'under' : d != null && d > 0 ? 'over' : '');
      stRow += '<td class="' + cls.trim() + '">' + (v != null ? v : '·') + '</td>';
      diffRow += '<td class="' + cls.trim() + '">' + (d != null ? fmtToPar(d) : '·') + '</td>';
      if (done) { sum += state.strokes[i]; sumPar += HOLES[i].par; played++; }
    }
    stRow += '<td class="tot">' + (played ? sum : '·') + '</td></tr>';
    diffRow += '<td class="tot">' + (played ? fmtToPar(sum - sumPar) : '·') + '</td></tr>';
    $('sc-table').innerHTML = head + parRow + stRow + diffRow;
    const tp = sum - sumPar;
    $('sc-total').innerHTML = (state.mode === 'practice' ? '<span class="practice-tag">연습 모드</span>' : '') +
      (played
        ? '완료 <b>' + played + '</b>홀 · 총 <b>' + sum + '</b>타 · PAR ' + sumPar + ' · <span class="tp ' + (tp < 0 ? 'neg' : tp > 0 ? 'pos' : 'even') + '">' + fmtToPar(tp) + '</span>'
        : '완료된 홀 <b>0</b>홀 — 홀을 마치면 합계가 여기에 쌓여요');
    const best = getBest();
    $('sc-best').textContent = best ? '🏆 베스트 9홀 ' + fmtToPar(best.toPar) + ' · ' + best.total + '타 (' + best.date + ')' : '🏆 아직 베스트 기록이 없어요';
    $('btn-sc-restart').textContent = state.mode === 'round' ? '라운드 새로 시작' : '홈으로';
  }
  function hideResult() { const r = $('result'); if (r) r.hidden = true; }

  // =========================================================================
  // 9. 카메라
  // =========================================================================
  function camTarget() {
    const W = view.w, H = view.h;
    if (state.screen === 'home' || !state.hole) {
      const h = HOLES[0];
      const c = h.green;
      const sc = clamp(view.w / 380, 3.0, 6.0);
      const back = (view.h / 2 - Math.min(96, view.h * 0.12)) / sc; // 그린을 화면 위쪽에 보이게
      const cx = c.x + Math.cos(h.axis) * back, cy = c.y + Math.sin(h.axis) * back;
      return { x: cx, y: cy, scale: sc };
    }
    const h = state.hole;
    const cup = h.cup;
    const bp = ballGroundPos();
    const d = hypot(cup.x - bp.x, cup.y - bp.y);
    if (state.phase === 'celebrate') {
      const sc = clamp(Math.min(W, H) / 62, 3.2, 11);
      return { x: cup.x, y: cup.y - 3, scale: sc };
    }
    if (state.phase === 'flight' && state.shot) {
      // 샷 비행 중: 공을 부드럽게 따라가며 살짝 앞을 내다봄
      const sc = clamp(Math.min(W, H) / 110, 2.3, 8.5);
      const cur = ballGroundPos();
      const prev = sampleAtT(state.shot, state.shot.t - 0.12);
      let vx = cur.x - prev.x, vy = cur.y - prev.y;
      const vl = hypot(vx, vy) || 1;
      const lead = Math.min(vl * 1.5, 26);
      return { x: cur.x + (vx / vl) * lead, y: cur.y + (vy / vl) * lead, scale: sc };
    }
    if (d <= 52) {
      const cx = (bp.x + cup.x) / 2, cy = (bp.y + cup.y) / 2;
      const dx = Math.abs(cup.x - bp.x), dy = Math.abs(cup.y - bp.y);
      let sc = Math.min((W * 0.72) / Math.max(16, dx + 14), (H * 0.5) / Math.max(10, dy + 10));
      sc = clamp(sc, 4.0, 34);
      return { x: cx, y: cy, scale: sc };
    }
    // 중·장거리: 공과 컵을 한 화면에 담아 궤적 미리보기를 통째로 보여줌
    const dx = Math.abs(cup.x - bp.x), dy = Math.abs(cup.y - bp.y);
    const sc2 = clamp(Math.min((W * 0.8) / (dx + 30), (H * 0.64) / (dy + 24)), 1.6, 9);
    return { x: (bp.x + cup.x) / 2, y: (bp.y + cup.y) / 2, scale: sc2 };
  }
  function snapCam() { const t = camTarget(); state.cam.x = t.x; state.cam.y = t.y; state.cam.scale = t.scale; }

  function ballGroundPos() {
    if (state.phase === 'flight' && state.shot) {
      const s = sampleAt(state.shot);
      return { x: s.x, y: s.y };
    }
    return state.ball;
  }

  // =========================================================================
  // 10. 샷 재생
  // =========================================================================
  function sampleAt(sh) {
    const sm = sh.res.samples;
    let i = sh.mi;
    while (i < sm.length - 1 && sm[i + 1].t <= sh.t) i++;
    sh.mi = i;
    const a = sm[i], b = sm[Math.min(sm.length - 1, i + 1)];
    if (a === b || sh.t <= a.t) return a;
    const u = clamp((sh.t - a.t) / Math.max(1e-6, b.t - a.t), 0, 1);
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u };
  }

  function sampleAtT(sh, t) {
    const sm = sh.res.samples;
    const tt = clamp(t, 0, sm[sm.length - 1].t);
    let lo = 0, hi = sm.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (sm[mid].t <= tt) lo = mid; else hi = mid; }
    const a = sm[lo], b = sm[hi];
    const u = clamp((tt - a.t) / Math.max(1e-6, b.t - a.t), 0, 1);
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u };
  }

  function handleShotEvent(ev) {
    const A = window.BirdieAudio;
    if (ev.type === 'hit') {
      A.hit(ev.club);
      spawn(state.lastShotPos.x, state.lastShotPos.y, 5, { colors: ['#e9f7e2', '#ffffff', '#bfe6b4'], speed: 1.6, g: 1.5, r: 0.28, life: 0.35 });
    } else if (ev.type === 'land') {
      A.land(ev.surface);
      if (ev.surface === 'bunker') { A.sand(); spawn(ev.x, ev.y, 18, { colors: ['#f6e6bb', '#e6cc93', '#c9a869', '#fff4d6'], speed: 3.4, g: 8, r: 0.42, life: 0.6 }); }
      else if (ev.surface === 'rough') spawn(ev.x, ev.y, 8, { colors: ['#7fcf74', '#3f9a52', '#2f7d45'], speed: 2.2, g: 8, r: 0.3, life: 0.45 });
      else if (ev.surface === 'fairway') spawn(ev.x, ev.y, 7, { colors: ['#9be18b', '#63bd68', '#3f9a52'], speed: 2.0, g: 8, r: 0.28, life: 0.4 });
      else spawn(ev.x, ev.y, 5, { colors: ['#c8f2b8', '#8fd98a'], speed: 1.6, g: 8, r: 0.25, life: 0.35 });
    } else if (ev.type === 'tree') {
      A.tree();
      spawn(ev.x, ev.y, ev.big ? 16 : 10, { colors: ['#4fb566', '#2f8f4c', '#86d184', '#1f6b3b'], speed: 3.0, g: 3.2, r: 0.5, life: 0.9, shape: 'leaf' });
      if (!ev.big) toast('🌳 나뭇가지를 스쳤어요!', 1300);
      else toast('🌳 나무에 맞았어요!', 1500);
    } else if (ev.type === 'lip') {
      A.lip();
      toast('핀을 맞고 아쉽게 흘러나왔어요!', 1500);
    } else if (ev.type === 'water') {
      A.water();
      spawn(ev.x, ev.y, 30, { colors: ['#d4efff', '#7cc6f3', '#ffffff', '#3b9be2', '#1f6fc4'], speed: 4.4, g: 9, r: 0.5, life: 0.8 });
    } else if (ev.type === 'holed') {
      A.cup();
    }
  }

  function update(dt, now) {
    // 카메라
    const tgt = camTarget();
    const k = 1 - Math.exp(-dt * 5.2), ks = 1 - Math.exp(-dt * 3.0);
    state.cam.x += (tgt.x - state.cam.x) * k;
    state.cam.y += (tgt.y - state.cam.y) * k;
    state.cam.scale += (tgt.scale - state.cam.scale) * ks;

    // 샷 재생
    if (state.phase === 'flight' && state.shot) {
      const sh = state.shot, res = sh.res;
      sh.t += dt * state.speed;
      while (sh.ei < res.events.length && res.events[sh.ei].t <= sh.t) {
        handleShotEvent(res.events[sh.ei]);
        sh.ei++;
      }
      const sm = res.samples;
      const endT = sm[sm.length - 1].t;
      // 비행 중 실시간 남은 거리 표시
      const bpNow = ballGroundPos();
      const hNow = state.hole;
      $('hud-dist').textContent = String(Math.round(hypot(hNow.cup.x - bpNow.x, hNow.cup.y - bpNow.y)));
      if (sh.t >= endT + 0.3 && sh.ei >= res.events.length) {
        finalizeShot();
      }
    }
    updateParticles(dt);
  }

  // =========================================================================
  // 11. 파티클
  // =========================================================================
  const parts = [];
  function spawn(x, y, n, opt) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = (opt.speed || 4) * (0.3 + Math.random() * 0.95);
      const life = (opt.life || 0.6) * (0.6 + Math.random() * 0.7);
      parts.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (opt.lift || 0),
        g: opt.g == null ? 9 : opt.g, life, maxLife: life,
        r: (opt.r || 0.3) * (0.5 + Math.random()),
        color: opt.colors[Math.floor(Math.random() * opt.colors.length)],
        rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 9,
        shape: opt.shape || 'circle'
      });
    }
    if (parts.length > 420) parts.splice(0, parts.length - 420);
  }
  function updateParticles(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; p.rot += p.vr * dt;
      p.vx *= (1 - 1.2 * dt); p.vy *= (1 - 0.6 * dt);
    }
  }

  // =========================================================================
  // 12. 렌더링
  // =========================================================================
  function setWorld(rotate) {
    const W = view.w, H = view.h, s = state.cam.scale;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.translate(W / 2, H / 2);
    ctx.scale(s, s);
    if (rotate) ctx.rotate(rotate);
    ctx.translate(-state.cam.x, -state.cam.y);
  }
  function setScreen() { ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0); }
  function W2S(wx, wy) {
    const s = state.cam.scale;
    return { x: (wx - state.cam.x) * s + view.w / 2, y: (wy - state.cam.y) * s + view.h / 2 };
  }

  function fillBands(rot, band, color, parity) {
    const s = state.cam.scale;
    const c = Math.cos(rot), sn = Math.sin(rot);
    const cxp = state.cam.x * c + state.cam.y * sn;
    const cyp = -state.cam.x * sn + state.cam.y * c;
    const Rm = Math.hypot(view.w, view.h) / s / 2 + 26;
    ctx.save();
    setWorld(rot);
    ctx.fillStyle = color;
    const j0 = Math.floor((cyp - Rm) / band);
    for (let j = j0; j * band <= cyp + Rm; j++) {
      if ((((j % 2) + 2) % 2) === parity) ctx.fillRect(cxp - Rm, j * band, Rm * 2, band);
    }
    ctx.restore();
  }

  function roundRectPath(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  function render(now) {
    const W = view.w, H = view.h;
    const h = state.hole;
    setScreen();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#2b8246';
    ctx.fillRect(0, 0, W, H);
    if (!h) return;

    // ---- 1) 러프 (잔디 무늬)
    setWorld(0);
    {
      const s = state.cam.scale;
      const vx0 = state.cam.x - W / 2 / s - 10, vy0 = state.cam.y - H / 2 / s - 10;
      const vw = W / s + 20, vh = H / s + 20;
      ctx.fillStyle = '#2d8848';
      ctx.fillRect(vx0, vy0, vw, vh);
    }
    fillBands(-0.5, 15, '#2a8346', 1);

    // ---- 2) 페어웨이
    setWorld(0);
    ctx.fillStyle = '#54b767';
    ctx.fill(h.fairwayPoly);
    ctx.save();
    ctx.clip(h.fairwayPoly);
    fillBands(h.axis, 5.2, '#5fc172', 0);
    ctx.restore();
    setWorld(0);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = 'rgba(26,100,55,0.55)';
    ctx.stroke(h.fairwayPoly);
    // 시작/끝 둥글게
    [h.dense[0], h.dense[h.dense.length - 1]].forEach(function (p) {
      ctx.beginPath(); ctx.arc(p.x, p.y, p.w / 2 - 0.3, 0, TAU); ctx.fillStyle = '#54b767'; ctx.fill();
    });

    // ---- 3) 벙커
    for (let bi = 0; bi < h.bunkers.length; bi++) {
      const b = h.bunkers[bi];
      ctx.beginPath(); ctx.ellipse(b.x, b.y, b.rx, b.ry, b.rot, 0, TAU);
      const bg = ctx.createRadialGradient(b.x - b.rx * 0.3, b.y - b.ry * 0.35, 1, b.x, b.y, Math.max(b.rx, b.ry) * 1.15);
      bg.addColorStop(0, '#fbf0cd'); bg.addColorStop(0.55, '#ecd7a2'); bg.addColorStop(1, '#cfae72');
      ctx.fillStyle = bg; ctx.fill();
      ctx.lineWidth = 0.55; ctx.strokeStyle = '#b7975c'; ctx.stroke();
      ctx.save();
      ctx.translate(b.x, b.y); ctx.rotate(b.rot);
      for (let k = 0; k < b.specks.length; k++) {
        const sp = b.specks[k];
        ctx.beginPath(); ctx.arc(sp[0] * b.rx, sp[1] * b.ry, sp[2], 0, TAU);
        ctx.fillStyle = sp[3] ? 'rgba(255,255,255,0.42)' : 'rgba(140,104,54,0.28)';
        ctx.fill();
      }
      ctx.restore();
    }

    // ---- 4) 워터
    const tt = now / 1000;
    for (let wi = 0; wi < h.water.length; wi++) {
      const w = h.water[wi];
      ctx.save();
      ctx.beginPath(); ctx.ellipse(w.x, w.y, w.rx, w.ry, w.rot, 0, TAU);
      ctx.clip();
      const wg = ctx.createLinearGradient(w.x - w.rx, w.y - w.ry, w.x + w.rx, w.y + w.ry);
      wg.addColorStop(0, '#5cbbf0'); wg.addColorStop(0.55, '#2f92dd'); wg.addColorStop(1, '#1d6ec0');
      ctx.fillStyle = wg;
      ctx.fillRect(w.x - w.rx * 1.5, w.y - w.ry * 1.5, w.rx * 3, w.ry * 3);
      ctx.translate(w.x, w.y); ctx.rotate(w.rot);
      ctx.lineCap = 'round';
      for (let k = 0; k < 4; k++) {
        const ly = (-0.55 + k * 0.37) * w.ry + Math.sin(tt * 0.7 + k * 1.7) * w.ry * 0.08;
        const shift = Math.sin(tt * 0.5 + k) * w.rx * 0.28;
        ctx.beginPath();
        ctx.moveTo(-w.rx * 0.7 + shift, ly);
        ctx.quadraticCurveTo(-w.rx * 0.25 + shift, ly - w.ry * 0.1, shift, ly);
        ctx.quadraticCurveTo(w.rx * 0.25 + shift, ly + w.ry * 0.1, w.rx * 0.7 + shift, ly);
        ctx.strokeStyle = 'rgba(255,255,255,0.24)'; ctx.lineWidth = 0.55; ctx.stroke();
      }
      for (let k = 0; k < w.sparkles.length; k++) {
        const sp = w.sparkles[k];
        const tw = Math.max(0, Math.sin(tt * (1.1 + sp[3] * 1.4) + sp[2]));
        if (tw < 0.3) continue;
        const sx = sp[0] * w.rx, sy = sp[1] * w.ry;
        const r = (0.32 + 0.5 * tw) * (0.55 + sp[3] * 0.6);
        ctx.globalAlpha = 0.8 * tw;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(sx, sy - r * 1.9); ctx.quadraticCurveTo(sx + r * 0.25, sy - r * 0.25, sx + r * 1.9, sy);
        ctx.quadraticCurveTo(sx + r * 0.25, sy + r * 0.25, sx, sy + r * 1.9);
        ctx.quadraticCurveTo(sx - r * 0.25, sy + r * 0.25, sx - r * 1.9, sy);
        ctx.quadraticCurveTo(sx - r * 0.25, sy - r * 0.25, sx, sy - r * 1.9);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      setWorld(0);
      ctx.beginPath(); ctx.ellipse(w.x, w.y, w.rx, w.ry, w.rot, 0, TAU);
      ctx.lineWidth = 2.0; ctx.strokeStyle = 'rgba(16,84,140,0.7)'; ctx.stroke();
      ctx.lineWidth = 1.05; ctx.strokeStyle = 'rgba(220,242,255,0.95)'; ctx.stroke();
    }

    // ---- 5) 그린 (워터 위에 그려 아일랜드 그린이 물에 둘러싸여 보이게)
    const g = h.green;
    setWorld(0);
    const grd = ctx.createRadialGradient(g.x - g.r * 0.2, g.y - g.r * 0.25, g.r * 0.1, g.x, g.y, g.r);
    grd.addColorStop(0, '#a8e488'); grd.addColorStop(0.65, '#7dcd74'); grd.addColorStop(1, '#5ab566');
    ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, TAU); ctx.fillStyle = grd; ctx.fill();
    ctx.lineWidth = 1.6; ctx.strokeStyle = '#3f9a55'; ctx.stroke();
    ctx.lineWidth = 0.7; ctx.strokeStyle = 'rgba(230,250,225,0.85)'; ctx.beginPath(); ctx.arc(g.x, g.y, g.r + 1.0, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(g.x, g.y, g.r * 0.86, 0, TAU); ctx.lineWidth = 0.45; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.stroke();
    // 경사 화살표
    const mag = hypot(h.slope.x, h.slope.y);
    if (mag > 0.01) {
      const ang = Math.atan2(h.slope.y, h.slope.x);
      const step = 4.7;
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.strokeStyle = 'rgba(255,255,255,0.82)';
      ctx.lineWidth = 0.42; ctx.lineCap = 'round';
      for (let gy = g.y - g.r; gy <= g.y + g.r; gy += step) {
        for (let gx = g.x - g.r; gx <= g.x + g.r; gx += step) {
          const dd = hypot(gx - g.x, gy - g.y);
          if (dd > g.r * 0.8) continue;
          if (hypot(gx - h.cup.x, gy - h.cup.y) < g.r * 0.32) continue;
          ctx.globalAlpha = clamp(1.12 - dd / g.r, 0.22, 0.88) * clamp(0.6 + mag * 1.4, 0.6, 1);
          ctx.save(); ctx.translate(gx, gy); ctx.rotate(ang);
          ctx.beginPath(); ctx.moveTo(-1.25, 0); ctx.lineTo(0.75, 0); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(1.05, 0); ctx.lineTo(0.1, -0.6); ctx.lineTo(0.1, 0.6); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }
      ctx.restore();
    }

    // ---- 6) 나무
    for (let ti = 0; ti < h.trees.length; ti++) {
      const tr = h.trees[ti];
      setWorld(0);
      ctx.beginPath(); ctx.ellipse(tr.x + 1.7, tr.y + 1.9, tr.r * 1.02, tr.r * 0.92, 0, 0, TAU);
      ctx.fillStyle = 'rgba(0,0,0,0.20)'; ctx.fill();
      ctx.beginPath(); ctx.arc(tr.x, tr.y, tr.r * 0.16 + 0.3, 0, TAU);
      ctx.fillStyle = '#6b4a2c'; ctx.fill();
      ctx.fillStyle = '#1f7f47';
      for (let ci = 0; ci < 2; ci++) {
        const cc = tr.crown[ci];
        ctx.beginPath(); ctx.arc(tr.x + cc[0], tr.y + cc[1], cc[2], 0, TAU); ctx.fill();
      }
      const tg = ctx.createRadialGradient(tr.x - tr.r * 0.35, tr.y - tr.r * 0.4, tr.r * 0.08, tr.x, tr.y, tr.r);
      tg.addColorStop(0, '#58c47a'); tg.addColorStop(0.45, '#2f9c56'); tg.addColorStop(1, '#17603a');
      ctx.beginPath(); ctx.arc(tr.x, tr.y, tr.r * 0.86, 0, TAU); ctx.fillStyle = tg; ctx.fill();
      ctx.beginPath(); ctx.arc(tr.x - tr.r * 0.33, tr.y - tr.r * 0.38, tr.r * 0.3, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    }

    // ---- 7) 티박스
    setWorld(0);
    roundRectPath(ctx, -5, -8, 10, 12, 3);
    ctx.fillStyle = '#66c97b'; ctx.fill();
    ctx.lineWidth = 0.32; ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.stroke();
    [-3.2, 3.2].forEach(function (mx) {
      ctx.beginPath(); ctx.arc(mx, 1.5, 0.85, 0, TAU); ctx.fillStyle = '#f5f6f2'; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.25; ctx.stroke();
    });

    // ---- 8) 파티클 (월드)
    setWorld(0);
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      ctx.globalAlpha = clamp(p.life / (p.maxLife * 0.45), 0, 1);
      ctx.fillStyle = p.color;
      if (p.shape === 'leaf') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillRect(-p.r, -p.r * 0.55, p.r * 2, p.r * 1.1);
        ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // ---- 9) 컵 & 깃발 (화면 좌표)
    setScreen();
    drawCupFlag(h, now);

    // ---- 10) 조준/궤적
    drawAim(h, now);

    // ---- 11) 공
    if (!(state.phase === 'celebrate')) drawBall();

    // ---- 12) 미니맵
    if (state.screen === 'play') drawMinimap(h, now);
  }

  function drawCupFlag(h, now) {
    const p = W2S(h.cup.x, h.cup.y);
    const sc = state.cam.scale;
    const r = clamp(sc * 1.15, 2.8, 10);
    // 홀 컵
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 1.15, r * 0.64, 0, 0, TAU);
    ctx.fillStyle = '#0d2a1c'; ctx.fill();
    ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();

    // 홀인 골드 펄스
    if (state.holedAt && now - state.holedAt < 2200) {
      const k = (now - state.holedAt) / 2200;
      ctx.beginPath(); ctx.arc(p.x, p.y, 10 + k * 46, 0, TAU);
      ctx.strokeStyle = 'rgba(255,214,102,' + (1 - k * 0.85) + ')';
      ctx.lineWidth = 3 * (1 - k) + 0.5; ctx.stroke();
    }

    const poleH = clamp(sc * 3.4, 26, 70);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 4.2;
    ctx.beginPath(); ctx.moveTo(p.x + 2.2, p.y); ctx.lineTo(p.x + 2.2, p.y - poleH); ctx.stroke();
    ctx.strokeStyle = '#f7f7f2'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - poleH); ctx.stroke();
    const fw = clamp(poleH * 0.56, 15, 36), fh = clamp(poleH * 0.36, 10, 24);
    const wob = Math.sin(now * 0.006) * fw * 0.12;
    const top = p.y - poleH;
    ctx.beginPath();
    ctx.moveTo(p.x + 1, top + 1);
    ctx.quadraticCurveTo(p.x + fw * 0.5, top + fh * 0.15 + wob, p.x + fw, top + fh * 0.5 + wob * 1.3);
    ctx.quadraticCurveTo(p.x + fw * 0.5, top + fh * 0.72 + wob, p.x + 1, top + fh);
    ctx.closePath();
    const fg = ctx.createLinearGradient(p.x, top, p.x + fw, top + fh);
    fg.addColorStop(0, '#f45a5f'); fg.addColorStop(1, '#c8242f');
    ctx.fillStyle = fg; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(80,10,16,0.45)'; ctx.stroke();
    ctx.restore();
  }

  function drawBall() {
    let pos, z = 0;
    if (state.phase === 'flight' && state.shot) {
      const s = sampleAt(state.shot);
      pos = { x: s.x, y: s.y }; z = Math.max(0, s.z);
    } else pos = state.ball;
    const sc = state.cam.scale;
    const g = W2S(pos.x, pos.y);
    const br = clamp(sc * 0.42, 4.2, 12);
    const shR = br * clamp(1 - z * 0.02, 0.5, 1);
    ctx.beginPath(); ctx.ellipse(g.x + z * sc * 0.05, g.y + z * sc * 0.02, shR * 1.05, shR * 0.62, 0, 0, TAU);
    ctx.fillStyle = 'rgba(0,0,0,' + (0.34 * clamp(1 - z * 0.035, 0.3, 1)).toFixed(3) + ')'; ctx.fill();
    const bx = g.x, by = g.y - z * sc * H_VIS;
    const rr = br * (1 + Math.min(0.95, z * 0.035));
    if (z > 0.2) {
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(g.x, g.y);
      ctx.strokeStyle = 'rgba(255,255,255,0.24)'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.stroke(); ctx.setLineDash([]);
    }
    const bg = ctx.createRadialGradient(bx - rr * 0.35, by - rr * 0.4, rr * 0.1, bx, by, rr);
    bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.68, '#f1f3f0'); bg.addColorStop(1, '#c7d1ca');
    ctx.beginPath(); ctx.arc(bx, by, rr, 0, TAU); ctx.fillStyle = bg; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(20,50,32,0.55)'; ctx.stroke();
  }

  function drawPill(x, y, text, bg, color, fontPx, bold) {
    ctx.font = (bold ? '700 ' : '600 ') + fontPx + 'px "Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
    const w = ctx.measureText(text).width + 14;
    const h = fontPx + 9;
    roundRectPath(ctx, x - w / 2, y - h / 2, w, h, h / 2);
    ctx.fillStyle = bg; ctx.fill();
    ctx.fillStyle = color;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
  }

  function drawPreview(prev, now) {
    const sc = state.cam.scale;
    const sm = prev.samples;
    let landT = -1;
    for (let i = 0; i < prev.events.length; i++) if (prev.events[i].type === 'land') { landT = prev.events[i].t; break; }
    let acc = 0, last = sm[0];
    for (let i = 1; i < sm.length; i++) {
      const s = sm[i];
      acc += hypot(s.x - last.x, s.y - last.y); last = s;
      const after = landT > 0 && s.t > landT;
      const step = landT > 0 ? (after ? 4.2 : 7.2) : 3.2;
      if (acc >= step) {
        acc = 0;
        const p = W2S(s.x, s.y);
        ctx.beginPath(); ctx.arc(p.x, p.y, after ? 1.9 : 2.7, 0, TAU);
        ctx.fillStyle = after ? 'rgba(255,255,255,0.55)' : 'rgba(255,240,190,0.95)';
        ctx.fill();
        ctx.lineWidth = after ? 0 : 1; ctx.strokeStyle = 'rgba(40,70,30,0.45)'; if (!after) ctx.stroke();
      }
    }
    // 착지 지점
    if (prev.landPoint && landT > 0 && !prev.water) {
      const lp = W2S(prev.landPoint.x, prev.landPoint.y);
      const fp0 = W2S(prev.final.x, prev.final.y);
      const sep = hypot(lp.x - fp0.x, lp.y - fp0.y);
      if (sep > 7) {
        ctx.beginPath(); ctx.arc(lp.x, lp.y, 5, 0, TAU);
        ctx.strokeStyle = 'rgba(255,224,138,0.95)'; ctx.lineWidth = 1.6; ctx.stroke();
        if (sep > 44) drawPill(lp.x, lp.y - 16, Math.round(prev.carry) + 'm', 'rgba(10,36,26,0.72)', '#ffe9a8', 10, true);
      }
    }
    // 최종 지점
    const fp = W2S(prev.final.x, prev.final.y);
    const col = prev.water ? '#ff7070' : prev.holed ? '#7dffa8' : '#ffe08a';
    const pulse = 9 + Math.sin(now * 0.008) * 1.5;
    ctx.beginPath(); ctx.arc(fp.x, fp.y, pulse, 0, TAU);
    ctx.strokeStyle = col; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.beginPath(); ctx.arc(fp.x, fp.y, 2.6, 0, TAU); ctx.fillStyle = col; ctx.fill();
    const label = prev.water ? '⚠ 워터 해저드' : prev.holed ? '🎯 홀인!' : Math.round(prev.total) + 'm';
    drawPill(fp.x, fp.y - 24, label, prev.water ? 'rgba(90,16,16,0.86)' : prev.holed ? 'rgba(10,60,32,0.88)' : 'rgba(10,36,26,0.8)', col, 12, true);
  }

  function drawAim(h, now) {
    if (state.screen !== 'play' || state.phase !== 'aim') return;
    const ballS = W2S(state.ball.x, state.ball.y);
    const cupS = W2S(h.cup.x, h.cup.y);
    // 핀 라인 (점선)
    ctx.save();
    ctx.setLineDash([3, 7]); ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.beginPath(); ctx.moveTo(ballS.x, ballS.y); ctx.lineTo(cupS.x, cupS.y); ctx.stroke();
    ctx.restore();

    const dr = state.drag;
    if (!dr || !dr.active || dr.len <= 6) {
      // 공 주변 펄스 링
      const pr = 15 + Math.sin(now * 0.005) * 3;
      ctx.beginPath(); ctx.arc(ballS.x, ballS.y, pr, 0, TAU);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
      return;
    }

    const prev = simulateShot(h, state.ball, state.lie, state.club, dr.dir, dr.power);
    drawPreview(prev, now);

    // 새총 밴드 & 당김 지점
    ctx.beginPath(); ctx.moveTo(ballS.x, ballS.y); ctx.lineTo(dr.cx, dr.cy);
    ctx.strokeStyle = 'rgba(255,214,120,0.9)'; ctx.lineWidth = 2.6; ctx.setLineDash([6, 5]); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(dr.cx, dr.cy, 12, 0, TAU);
    ctx.strokeStyle = '#ffd666'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.beginPath(); ctx.arc(dr.cx, dr.cy, 3.6, 0, TAU); ctx.fillStyle = '#ffd666'; ctx.fill();

    // 발사 방향 화살표
    const ax = Math.cos(dr.dir), ay = Math.sin(dr.dir);
    ctx.beginPath(); ctx.moveTo(ballS.x + ax * 18, ballS.y + ay * 18); ctx.lineTo(ballS.x + ax * 42, ballS.y + ay * 42);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath();
    const hx = ballS.x + ax * 46, hy = ballS.y + ay * 46;
    ctx.moveTo(hx + ax * 8, hy + ay * 8);
    ctx.lineTo(hx - ay * 6, hy + ax * 6);
    ctx.lineTo(hx + ay * 6, hy - ax * 6);
    ctx.closePath(); ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill();

    // 파워 게이지
    const bw = 112, bh = 13, bx = ballS.x - bw / 2, by = ballS.y + 30;
    roundRectPath(ctx, bx - 2, by - 2, bw + 4, bh + 4, (bh + 4) / 2);
    ctx.fillStyle = 'rgba(8,30,22,0.72)'; ctx.fill();
    const pw = Math.max(3, bw * dr.power);
    roundRectPath(ctx, bx, by, pw, bh, bh / 2);
    const pg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    pg.addColorStop(0, '#8fe08a'); pg.addColorStop(0.55, '#ffd666'); pg.addColorStop(1, '#ff6f5e');
    ctx.fillStyle = pg; ctx.fill();
    const pct = Math.round(dr.power * 100);
    const info = '파워 ' + pct + '% · ' + (prev.water ? '물!' : prev.holed ? 'IN!' : Math.round(prev.total) + 'm');
    ctx.font = '700 12px "Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(8,30,22,0.8)';
    ctx.strokeText(info, ballS.x, by + bh + 15);
    ctx.fillStyle = '#fff7de'; ctx.fillText(info, ballS.x, by + bh + 15);
  }

  function drawMinimap(h, now) {
    const W = view.w, H = view.h;
    const mmW = clamp(W * 0.15, 64, 120), mmH = mmW * 1.28;
    const x0 = 12, y0 = H - mmH - 12;
    roundRectPath(ctx, x0, y0, mmW, mmH, 10);
    ctx.fillStyle = 'rgba(6,30,22,0.74)'; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.stroke();

    const b = h.bounds;
    const bw = b.maxX - b.minX, bh = b.maxY - b.minY;
    const pad = 7;
    const k = Math.min((mmW - pad * 2) / bw, (mmH - pad * 2 - 12) / bh);
    const ox = x0 + mmW / 2 - (b.minX + bw / 2) * k;
    const oy = y0 + 12 + (mmH - 12) / 2 - (b.minY + bh / 2) * k;
    const M = function (wx, wy) { return { x: ox + wx * k, y: oy + wy * k }; };

    ctx.save();
    roundRectPath(ctx, x0, y0, mmW, mmH, 10); ctx.clip();
    // 페어웨이
    ctx.beginPath();
    for (let i = 0; i < h.dense.length; i++) {
      const p = M(h.dense[i].x, h.dense[i].y);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(3, 9 * k); ctx.strokeStyle = 'rgba(88,190,108,0.92)'; ctx.stroke();
    // 워터
    for (let i = 0; i < h.water.length; i++) {
      const w = h.water[i]; const p = M(w.x, w.y);
      ctx.beginPath(); ctx.ellipse(p.x, p.y, Math.max(1.5, w.rx * k), Math.max(1.5, w.ry * k), w.rot, 0, TAU);
      ctx.fillStyle = 'rgba(70,160,235,0.95)'; ctx.fill();
    }
    // 벙커
    for (let i = 0; i < h.bunkers.length; i++) {
      const bk = h.bunkers[i]; const p = M(bk.x, bk.y);
      ctx.beginPath(); ctx.ellipse(p.x, p.y, Math.max(1.2, bk.rx * k), Math.max(1.2, bk.ry * k), bk.rot, 0, TAU);
      ctx.fillStyle = 'rgba(232,205,150,0.95)'; ctx.fill();
    }
    // 그린
    const gp = M(h.green.x, h.green.y);
    ctx.beginPath(); ctx.arc(gp.x, gp.y, Math.max(2.2, h.green.r * k), 0, TAU);
    ctx.fillStyle = '#93e284'; ctx.fill();
    // 공 → 컵 점선
    const bp = M(state.ball.x, state.ball.y), cp = M(h.cup.x, h.cup.y);
    ctx.setLineDash([2, 3]); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.moveTo(bp.x, bp.y); ctx.lineTo(cp.x, cp.y); ctx.stroke(); ctx.setLineDash([]);
    // 컵
    ctx.beginPath(); ctx.arc(cp.x, cp.y, 2.4, 0, TAU); ctx.fillStyle = '#ff5a5f'; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = '#fff'; ctx.stroke();
    // 공
    const pr = 3.4 + Math.sin(now * 0.006) * 0.8;
    ctx.beginPath(); ctx.arc(bp.x, bp.y, pr + 2.5, 0, TAU); ctx.strokeStyle = 'rgba(255,214,102,0.85)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.beginPath(); ctx.arc(bp.x, bp.y, 3, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.restore();

    // 라벨
    ctx.font = '700 10px "Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('HOLE ' + h.num + ' · ' + Math.round(h.length) + 'm', x0 + 8, y0 + 5);
  }

  // =========================================================================
  // 13. 입력
  // =========================================================================
  function dirToCup() {
    const h = state.hole;
    return Math.atan2(h.cup.y - state.ball.y, h.cup.x - state.ball.x);
  }

  function canvasPos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function onPointerDown(e) {
    if (state.screen !== 'play' || state.phase !== 'aim') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    window.BirdieAudio.unlock();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    const p = canvasPos(e);
    state.drag = { id: e.pointerId, sx: p.x, sy: p.y, cx: p.x, cy: p.y, len: 0, power: 0, dir: dirToCup(), active: true };
  }

  function onPointerMove(e) {
    const dr = state.drag;
    if (!dr || e.pointerId !== dr.id) return;
    e.preventDefault();
    const p = canvasPos(e);
    dr.cx = p.x; dr.cy = p.y;
    const dx = dr.sx - p.x, dy = dr.sy - p.y;
    dr.len = hypot(dx, dy);
    dr.maxDrag = clamp(Math.min(view.w, view.h) * 0.3, 70, 190);
    dr.power = clamp(dr.len / dr.maxDrag, 0, 1);
    if (dr.len > 8) dr.dir = Math.atan2(dy, dx);
  }

  function onPointerUp(e) {
    const dr = state.drag;
    if (!dr || e.pointerId !== dr.id) return;
    e.preventDefault();
    state.drag = null;
    if (dr.len < 12 || dr.power < 0.04) { window.BirdieAudio.ui(); return; } // 취소 영역
    fireShot(dr.dir, dr.power);
  }

  // =========================================================================
  // 14. 이벤트 바인딩 & 초기화
  // =========================================================================
  function bindEvents() {
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    $('btn-round').addEventListener('click', function () { window.BirdieAudio.ui(); startRound(); });
    $('btn-resume').addEventListener('click', function () { window.BirdieAudio.ui(); resumeRound(); });
    $('btn-scorecard').addEventListener('click', openScorecard);
    $('btn-mute').addEventListener('click', toggleMute);
    $('btn-sc-close').addEventListener('click', function () { window.BirdieAudio.ui(); closeScorecard(); });
    $('btn-sc-resume').addEventListener('click', function () { window.BirdieAudio.ui(); closeScorecard(); });
    $('scorecard-modal').addEventListener('click', function (e) { if (e.target === $('scorecard-modal')) closeScorecard(); });
    $('btn-sc-restart').addEventListener('click', function () {
      window.BirdieAudio.ui();
      closeScorecard();
      if (state.mode === 'round') startRound(); else goHome();
    });
    $('btn-again').addEventListener('click', function () { window.BirdieAudio.ui(); hideResult(); startRound(); });
    $('btn-home2').addEventListener('click', function () { window.BirdieAudio.ui(); hideResult(); goHome(); });
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeScorecard(); }
    });

    let rzT = null;
    const onResize = function () { if (rzT) cancelAnimationFrame(rzT); rzT = requestAnimationFrame(function () { resizeCanvas(); }); };
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(onResize);
      ro.observe($('stage'));
    }
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
  }

  function resizeCanvas() {
    const stage = $('stage');
    const rect = stage.getBoundingClientRect();
    const dpr = clamp(window.devicePixelRatio || 1, 1, 2.5);
    view.w = Math.max(280, Math.round(rect.width));
    view.h = Math.max(220, Math.round(rect.height));
    view.dpr = dpr;
    canvas.width = Math.round(view.w * dpr);
    canvas.height = Math.round(view.h * dpr);
    canvas.style.width = view.w + 'px';
    canvas.style.height = view.h + 'px';
  }

  let lastT = 0;
  function loop(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000 || 0.016);
    lastT = now;
    update(dt, now);
    render(now);
    requestAnimationFrame(loop);
  }

  function init() {
    state.muted = false;
    try {
      state.muted = localStorage.getItem(STORE.mute) === '1';
      state.hintDone = localStorage.getItem(STORE.hint) === '1';
    } catch (e) {}
    window.BirdieAudio.setMuted(state.muted);
    const mb = $('btn-mute');
    mb.textContent = state.muted ? '🔇' : '🔊';
    mb.setAttribute('aria-pressed', state.muted ? 'true' : 'false');
    mb.setAttribute('aria-label', state.muted ? '소리 켜기' : '소리 끄기');

    buildClubBar();
    buildHoleGrid();
    bindEvents();
    resizeCanvas();
    goHome();
    requestAnimationFrame(loop);
  }

  // =========================================================================
  // 15. QA/디버그 훅
  // =========================================================================
  window.__birdieLab = {
    state: function () {
      const h = state.hole;
      const d = h ? hypot(h.cup.x - state.ball.x, h.cup.y - state.ball.y) : 0;
      return {
        screen: state.screen, mode: state.mode, holeNumber: state.holeIndex + 1, holeName: h ? h.name : '', par: h ? h.par : 0,
        holeLength: h ? Math.round(h.length) : 0,
        strokes: state.currentStrokes, strokesArr: state.strokes.slice(),
        toPar: h ? roundSummary().toPar : 0,
        distToCup: Math.round(d * 10) / 10,
        club: state.club, recommended: state.recommended, clubManual: state.clubManual,
        muted: state.muted, lie: state.lie, phase: state.phase,
        ball: { x: state.ball.x, y: state.ball.y },
        cup: h ? { x: h.cup.x, y: h.cup.y } : null, tee: h ? { x: h.tee.x, y: h.tee.y } : null,
        wind: h ? h.wind : null,
        scorecardOpen: !$('scorecard-modal').hidden, resultOpen: !$('result').hidden,
        homeOpen: document.body.classList.contains('home-mode'),
        best: getBest(), hasSave: !!readSave(),
        banner: state.phase === 'celebrate' ? $('banner-main').textContent : '',
        bannerSub: state.phase === 'celebrate' ? $('banner-sub').textContent : '',
        bannerActions: Array.from(document.querySelectorAll('#banner-actions .btn')).map(function (b) { return b.textContent; }),
        selectedClubs: Array.from(document.querySelectorAll('.club.selected')).map(function (b) { return b.dataset.club; }),
        recommendedClubs: Array.from(document.querySelectorAll('.club.recommended')).map(function (b) { return b.dataset.club; }),
        holes: HOLES.map(function (x) { return { n: x.num, par: x.par, len: Math.round(x.length), name: x.name }; }),
        totalPar: TOTAL_PAR, totalLen: TOTAL_LEN,
        views: { w: view.w, h: view.h }
      };
    },
    actions: {
      startRound: startRound,
      startPractice: startPractice,
      resumeRound: resumeRound,
      goHome: goHome,
      selectClub: function (id) { selectClub(id, true); },
      toggleMute: toggleMute,
      openScorecard: openScorecard,
      closeScorecard: closeScorecard,
      nextHole: nextHole,
      shoot: function (dir, power) { return fireShot(dir, power); },
      setSpeed: function (k) { state.speed = clamp(Number(k) || 1, 0.25, 60); return state.speed; },
      predict: function (dir, power, clubId) {
        const r = simulateShot(state.hole, state.ball, state.lie, clubId || state.club, dir, power);
        return { holed: r.holed, water: r.water, total: r.total, final: r.final, surface: r.surface, lip: r.lip, trees: r.trees };
      },
      bannerAction: function (i) { const b = document.querySelectorAll('#banner-actions .btn'); if (b[i]) b[i].click(); }
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
