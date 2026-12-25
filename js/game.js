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
    hint: 'birdielab_hint_v1',
    golfer: 'birdielab_golfer_v1'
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

  // =========================================================================
  // 1.5 골퍼 캐릭터 (오리지널 일러스트 스타일) + 타이밍 게이지 상수
  // =========================================================================
  const GOLFERS = {
    pink: {
      id: 'pink', name: '핑크 스윙', role: '여성 프로 룩',
      skin: '#f4c9a8', skinShade: '#dba57f',
      hair: '#6a4324', hairLight: '#9a6a3e', hairStyle: 'ponytail',
      hat: null, hatColor: '#ffffff',
      top: '#f6b3c0', topLight: '#ffd6dd', topShade: '#e3869a', collar: '#ffffff',
      sleeves: 'short', arm: null,
      bottom: 'skirt', bottomColor: '#f3f3f6', bottomShade: '#cfd3dc', pleat: true,
      shoes: '#ffffff', shoesSole: '#d7dae2', accent: '#e63946'
    },
    navy: {
      id: 'navy', name: '네이비 에이스', role: '여성 프로 룩',
      skin: '#f5cdae', skinShade: '#dba57f',
      hair: '#1d1720', hairLight: '#3d2f3d', hairStyle: 'bun',
      hat: 'visor', hatColor: '#ffffff',
      top: '#1d2a4c', topLight: '#33456f', topShade: '#111a33', collar: '#eef1f6',
      sleeves: 'long', arm: '#f4f5f8',
      bottom: 'skirt', bottomColor: '#1d2a4c', bottomShade: '#101830', pleat: true,
      shoes: '#ffffff', shoesSole: '#cfd4dc', accent: '#7cc6f3'
    },
    gray: {
      id: 'gray', name: '그레이 투어', role: '남성 프로 룩',
      skin: '#e9ba92', skinShade: '#c9946e',
      hair: '#1b1b1e', hairLight: '#3c3c42', hairStyle: 'short',
      hat: 'cap', hatColor: '#ffffff',
      top: '#8b9099', topLight: '#b1b6be', topShade: '#636871', collar: null,
      sleeves: 'long', arm: '#8b9099',
      bottom: 'pants', bottomColor: '#f0efe9', bottomShade: '#cbc9c0', pleat: false,
      shoes: '#1b1b1e', shoesSole: '#f5f5f2', accent: '#4fb566'
    },
    white: {
      id: 'white', name: '화이트 클래식', role: '남성 프로 룩',
      skin: '#e7b890', skinShade: '#c69570',
      hair: '#19191c', hairLight: '#3a3a40', hairStyle: 'short',
      hat: 'cap', hatColor: '#ffffff',
      top: '#f5f6f2', topLight: '#ffffff', topShade: '#cfd4cd', collar: '#ffffff',
      sleeves: 'short', arm: null,
      bottom: 'pants', bottomColor: '#1a2438', bottomShade: '#0d1424', pleat: false,
      shoes: '#ffffff', shoesSole: '#c6ccd6', accent: '#1a2438'
    }
  };
  const GOLFER_ORDER = ['pink', 'navy', 'gray', 'white'];

  const SWEEP_T = 1.05;                 // 바늘이 0→100% 가는 시간(초)
  const SWEET = { W1: 0.055, I7: 0.07, PW: 0.085, PT: 0.10 };   // 정타 존 반폭(파워 비율)
  const GOOD = { W1: 0.14, I7: 0.17, PW: 0.20, PT: 0.23 };      // GOOD 존 반폭
  const POWER_MIN = 0.12, POWER_MAX = 1.0;
  const AIM_STEP = 0.03;                // 조준 버튼 1회(rad ≈ 1.7°)
  const AIM_DRAG_K = 0.004;             // 캔버스 좌우 드래그 1px당 조준 회전(rad)
  const BACK_ANGLE = 205 * Math.PI / 180;
  const BACK_ANGLE_PT = 106 * Math.PI / 180;
  const FOLLOW_ANGLE = -120 * Math.PI / 180;
  const FOLLOW_ANGLE_PT = -70 * Math.PI / 180;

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
  function simulateShot(hole, start, lie, clubId, dir, power, curve) {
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
      const d2 = dir + (curve || 0) * 0.85;   // 퍼트는 초기 방향이 살짝 틀어짐
      rvx = Math.cos(d2) * v0; rvy = Math.sin(d2) * v0;
      return roll();
    }

    // ---- 플라이
    const carryCalm = club.carry * LIE_FACTORS[lie].carry * p;
    const theta = rad(club.launchDeg + (lie === 'bunker' ? 9 : 0));
    const vh = Math.sqrt(carryCalm * G / (2 * Math.tan(theta)));
    let vz = vh * Math.tan(theta);
    let vx = vh * Math.cos(dir), vy = vh * Math.sin(dir);
    const wax = hole.windVec.x * WIND_K, way = hole.windVec.y * WIND_K;
    // 훅/슬라이스: 비행 방향의 오른쪽(+)/왼쪽(−)으로 일정한 가속
    let cax = 0, cay = 0;
    if (curve) {
      const tFly = Math.max(0.3, 2 * vh * Math.tan(theta) / G);
      const ca = curve * vh / tFly;
      cax = -Math.sin(dir) * ca; cay = Math.cos(dir) * ca;
    }

    let flying = true;
    while (flying) {
      t += dt;
      vx += (wax + cax) * dt; vy += (way + cay) * dt;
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
    speed: 1,                // 재생 배속(테스트용, 기본 1)
    // ---- 조준 · 스윙 게이지 · 골퍼 ----
    aimDir: 0,               // 조준 방향(rad)
    targetPower: 0.86,       // 목표 파워(0..1)
    targetManual: false,
    sweep: null,             // { t, power } 게이지 작동 중
    swing: { mode: 'address', angle: 0, t: 0, from: 0, to: 0, dur: 0.2, followT: 0 },
    preview: null,
    previewKey: '',
    lastJudge: null,
    golfer: 'pink',
    flash: null
  };
  const ui = { panelH: 0 };

  function resetSwing() {
    state.sweep = null;
    state.swing = { mode: 'address', angle: 0, t: 0, from: 0, to: 0, dur: 0.2, followT: 0 };
  }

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
    hideJudge();
    setRecommended();
    resetSwing();
    state.lastJudge = null;
    state.flash = null;
    state.aimDir = dirToCup();
    state.targetManual = false;
    state.targetPower = computeAutoPower();
    state.previewKey = '';
    measurePanel();
    snapCam();
    updateHUD();
    showHoleIntro(h);
    renderScorecardIfOpen();
    maybeShowHint();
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
    hideJudge();
    closeGolferPop();
    closeScorecard();
    hideResult();
    state.drag = null;
    state.phase = 'aim';
    state.shot = null;
    resetSwing();
    state.screen = 'home';
    state.hole = HOLES[0];
    document.body.classList.add('home-mode');
    refreshHome();
    snapCam();
    refreshShotUI();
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
      hideJudge();
      setRecommended();
      resetSwing();
      state.lastJudge = null;
      state.aimDir = dirToCup();
      state.targetManual = false;
      state.targetPower = computeAutoPower();
      state.previewKey = '';
      measurePanel();
      snapCam();
      updateHUD();
      showHoleIntro(state.hole);
      renderScorecardIfOpen();
      maybeShowHint();
    }
  }

  function fireShot(dir, power, curve, judge) {
    if (state.phase !== 'aim' || state.screen !== 'play') return false;
    state.aimDir = dir;
    const res = simulateShot(state.hole, state.ball, state.lie, state.club, dir, power, curve || 0);
    state.currentStrokes += 1;
    state.lastShotPos = { x: state.ball.x, y: state.ball.y };
    state.shot = { res, t: 0, mi: 0, ei: 0, judge: judge || null };
    state.lastJudge = judge || null;
    state.phase = 'flight';
    state.drag = null;
    state.sweep = null;
    if (!state.hintDone) {
      state.hintDone = true;
      try { localStorage.setItem(STORE.hint, '1'); } catch (e) {}
    }
    hideDragHint();
    if (judge) {
      showJudge(judge, res);
      if (judge.verdict === 'perfect') {
        spawn(state.ball.x, state.ball.y, 26, { colors: ['#ffd666', '#fff3b0', '#ffe9a8', '#7dffa8', '#ffffff'], speed: 5.6, g: 2.4, r: 0.42, life: 0.95, shape: 'star' });
        state.flash = { x: state.ball.x, y: state.ball.y, t: 0 };
      }
    }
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
      state.sweep = null;
      onHoleHoled();
    } else if (res.water) {
      state.currentStrokes += 1; // 벌타
      state.ball = { x: state.lastShotPos.x, y: state.lastShotPos.y };
      state.lie = lieAt(state.ball.x, state.ball.y, h);
      state.phase = 'aim';
      state.clubManual = false;
      setRecommended();
      startSwingReset();
      resetAimForNextShot();
      toast('💧 워터 해저드! +1타 · 이전 위치에서 다시', 2600);
      updateHUD();
      saveRound();
    } else {
      state.ball = { x: res.final.x, y: res.final.y };
      state.lie = res.surface;
      state.phase = 'aim';
      state.clubManual = false;
      setRecommended();
      startSwingReset();
      resetAimForNextShot();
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
    resetSwing();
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
  // 7.5 조준 · 스윙 게이지(정타) · 판정 · 골퍼
  // =========================================================================
  function needleAt(t) {
    const u = (t / SWEEP_T) % 2;
    const k = u < 0 ? u + 2 : u;
    return k <= 1 ? k : 2 - k;
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= TAU;
    while (a < -Math.PI) a += TAU;
    return a;
  }

  // 핀까지 딱 맞는 목표 파워(자동)
  function computeAutoPower() {
    const h = state.hole;
    if (!h) return 0.85;
    const dx = h.cup.x - state.ball.x, dy = h.cup.y - state.ball.y;
    const dir = Math.atan2(dy, dx);
    if (state.club === 'PT') {
      const dCup = hypot(dx, dy);
      const maxD = clamp(dCup * 1.6 + 6, 14, 58);
      return clamp(Math.sqrt(Math.max(0.01, dCup) / maxD), POWER_MIN, 0.96);
    }
    let best = null;
    for (let i = 12; i <= 96; i++) {
      const p = i / 100;
      const r = simulateShot(h, state.ball, state.lie, state.club, dir, p, 0);
      const df = hypot(r.final.x - h.cup.x, r.final.y - h.cup.y);
      const sc = df + (r.water ? 500 : 0) + (r.trees ? 40 : 0) + (r.surface === 'bunker' ? 18 : 0) - (r.holed ? 1500 : 0);
      if (!best || sc < best.sc) best = { sc, p };
    }
    return best ? clamp(best.p, POWER_MIN, 0.96) : 0.85;
  }

  // 정타(무커브) 기준 예상 궤적 — 같은 시뮬레이션 사용
  function currentPreview() {
    if (!state.hole || state.screen !== 'play') return null;
    const key = [state.aimDir.toFixed(4), state.targetPower.toFixed(3), state.club,
      state.ball.x.toFixed(2), state.ball.y.toFixed(2), state.holeIndex, state.lie].join('|');
    if (state.previewKey !== key || !state.preview) {
      state.previewKey = key;
      state.preview = simulateShot(state.hole, state.ball, state.lie, state.club, state.aimDir, state.targetPower, 0);
    }
    return state.preview;
  }

  function setTargetPower(p, manual) {
    if (state.sweep) return;
    state.targetPower = clamp(p, POWER_MIN, POWER_MAX);
    state.targetManual = !!manual;
    state.previewKey = '';
    refreshShotUI();
  }

  function aimBy(d) {
    if (state.sweep) return;
    state.aimDir = normalizeAngle(state.aimDir + d);
    state.previewKey = '';
    refreshShotUI();
  }

  function startSweep() {
    if (state.screen !== 'play' || state.phase !== 'aim' || state.sweep) return false;
    if (!$('scorecard-modal').hidden || !$('result').hidden) return false;
    window.BirdieAudio.unlock();
    window.BirdieAudio.ui();
    closeGolferPop();
    state.sweep = { t: 0, power: 0 };
    state.swing.mode = 'back';
    state.swing.angle = 0;
    refreshShotUI();
    return true;
  }

  function startSwingReset() {
    const sw = state.swing;
    sw.mode = 'reset'; sw.t = 0; sw.from = sw.angle; sw.to = 0; sw.dur = 0.34;
  }

  function cancelSweep() {
    if (!state.sweep) return;
    state.sweep = null;
    startSwingReset();
    refreshShotUI();
  }

  function resetAimForNextShot() {
    state.sweep = null;
    state.aimDir = dirToCup();
    state.targetManual = false;
    state.targetPower = computeAutoPower();
    state.previewKey = '';
  }

  // 바늘 위치 − 목표 파워 → 판정(정타/GOOD/MISS)
  function judgeShot(err, clubId) {
    const sweet = SWEET[clubId], good = GOOD[clubId];
    const a = Math.abs(err);
    const fast = err > 0;
    if (a <= sweet) {
      return { verdict: 'perfect', mult: 1, curve: 0, err: err, label: 'PERFECT!', sub: '정타!', side: '정타' };
    }
    const dirR = fast ? -1 : 1;   // 빠름 = 왼쪽 훅(−), 느림 = 오른쪽 슬라이스(+)
    if (a <= good) {
      const t = (a - sweet) / Math.max(1e-6, good - sweet);
      return {
        verdict: 'good', mult: lerp(0.93, 0.84, t), curve: dirR * rad(lerp(1.2, 2.8, t)), err: err,
        label: 'GOOD', sub: fast ? '살짝 빠름 · 살짝 훅' : '살짝 느림 · 살짝 슬라이스', side: fast ? '빠름' : '느림'
      };
    }
    const t = clamp((a - good) / 0.34, 0, 1);
    return {
      verdict: 'miss', mult: lerp(0.72, 0.55, t), curve: dirR * rad(lerp(3.4, 9.0, t)), err: err,
      label: 'MISS', sub: fast ? '크게 빠름 · 훅' : '크게 느림 · 슬라이스', side: fast ? '빠름' : '느림'
    };
  }

  function stopSweep() {
    if (!state.sweep || state.phase !== 'aim' || state.screen !== 'play') return false;
    const clubId = state.club;
    const needle = state.sweep.power;
    const target = state.targetPower;
    const j = judgeShot(needle - target, clubId);
    state.sweep = null;
    let p = target * j.mult;
    if (clubId === 'PT') p = target * Math.sqrt(j.mult);
    p = clamp(p, 0.03, 1);
    // 스윙 스루(임팩트) 애니메이션
    const sw = state.swing;
    sw.mode = 'thru'; sw.t = 0; sw.from = sw.angle;
    sw.to = clubId === 'PT' ? FOLLOW_ANGLE_PT : FOLLOW_ANGLE;
    sw.dur = 0.24;
    const judge = {
      verdict: j.verdict, label: j.label, sub: j.sub, side: j.side, err: j.err,
      needle: needle, target: target, mult: j.mult, curveDeg: j.curve * 180 / Math.PI,
      power: p, club: clubId
    };
    return fireShot(state.aimDir, p, j.curve, judge);
  }

  function updateSwing(dt, now) {
    const sw = state.swing;
    if (sw.mode === 'thru') {
      sw.t += dt;
      const u = clamp(sw.t / sw.dur, 0, 1);
      const e = 1 - Math.pow(1 - u, 3);
      sw.angle = lerp(sw.from, sw.to, e);
      if (u >= 1) { sw.mode = 'follow'; sw.angle = sw.to; sw.followT = 0; }
    } else if (sw.mode === 'follow') {
      sw.followT = (sw.followT || 0) + dt;
      const k = clamp(sw.followT / 0.5, 0, 1);
      sw.angle = sw.to + Math.sin(k * Math.PI) * rad(5) * Math.exp(-sw.followT * 5);
    } else if (sw.mode === 'reset') {
      sw.t += dt;
      const u = clamp(sw.t / sw.dur, 0, 1);
      const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      sw.angle = lerp(sw.from, 0, e);
      if (u >= 1) { sw.mode = 'address'; sw.angle = 0; }
    } else if (sw.mode === 'address') {
      sw.angle = rad(2.2) * Math.sin(now * 0.0017) + rad(1.4) * Math.sin(now * 0.0008 + 1.3);
    }
    // 'back'는 update()에서 바늘 위치에 맞춰 설정
  }

  let judgeTimer = null;
  function showJudge(j, res) {
    const el = $('judge');
    if (!el) return;
    const isPutt = j.club === 'PT';
    const dist = isPutt ? (Math.round(res.total * 10) / 10) + 'm' : Math.round(res.carry) + 'm';
    let main, sub;
    if (j.verdict === 'perfect') { main = 'PERFECT!'; sub = '정타! · ' + (isPutt ? dist : '캐리 ' + dist); }
    else if (j.verdict === 'good') { main = 'GOOD'; sub = j.sub + ' · ' + (isPutt ? dist : '캐리 ' + dist); }
    else { main = 'MISS'; sub = j.sub + ' · ' + (isPutt ? dist : '캐리 ' + dist); }
    el.dataset.kind = j.verdict;
    el.innerHTML = '<span class="j-main">' + main + '</span><span class="j-sub">' + sub + '</span>';
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    if (judgeTimer) clearTimeout(judgeTimer);
    judgeTimer = setTimeout(function () { el.classList.remove('show'); }, j.verdict === 'perfect' ? 1750 : 1350);
  }
  function hideJudge() {
    const el = $('judge');
    if (el) el.classList.remove('show');
    if (judgeTimer) { clearTimeout(judgeTimer); judgeTimer = null; }
  }

  function refreshShotUI() {
    const panel = $('swing-panel');
    if (!panel) return;
    const show = state.screen === 'play' && state.phase === 'aim';
    panel.classList.toggle('hide', !show);
    const sv = $('swingview');
    if (sv) {
      sv.classList.toggle('hide', !(state.screen === 'play' && state.phase !== 'celebrate'));
      const gd0 = GOLFERS[state.golfer] || GOLFERS.pink;
      $('sv-name').textContent = gd0.name;
      $('sv-club').textContent = CLUBS[state.club].badge;
    }
    if (!show) { closeGolferPop(); return; }
    const club = state.club;
    const sw = SWEET[club], gd = GOOD[club];
    const t = state.targetPower;
    const sweet = $('gauge-sweet'), good = $('gauge-good');
    const s0 = clamp(t - sw, 0, 1) * 100, s1 = clamp(t + sw, 0, 1) * 100;
    const g0 = clamp(t - gd, 0, 1) * 100, g1 = clamp(t + gd, 0, 1) * 100;
    sweet.style.left = s0.toFixed(2) + '%';
    sweet.style.width = Math.max(0, s1 - s0).toFixed(2) + '%';
    good.style.left = g0.toFixed(2) + '%';
    good.style.width = Math.max(0, g1 - g0).toFixed(2) + '%';
    $('sp-power').textContent = Math.round(t * 100) + '%';
    const prev = currentPreview();
    if (prev) $('sp-dist').textContent = prev.water ? '⚠ 워터' : prev.holed ? '🎯 홀인!' : Math.round(prev.total) + 'm';
    const armed = !!state.sweep;
    $('btn-swing').classList.toggle('armed', armed);
    $('btn-swing-label').textContent = armed ? '임팩트!' : '스윙 시작';
    $('btn-swing-sub').textContent = armed ? '빛나는 정타 존에 맞춰 탭!' : '정타를 맞히면 최고 거리!';
    const nd = $('gauge-needle');
    nd.classList.toggle('show', armed);
    if (armed) nd.style.left = (state.sweep.power * 100).toFixed(2) + '%';
  }

  function measurePanel() {
    const sp = $('swing-panel');
    const stage = $('stage');
    if (!sp || !stage) return;
    if (document.body.classList.contains('home-mode')) { ui.panelH = 0; return; }
    const sr = stage.getBoundingClientRect();
    const pr = sp.getBoundingClientRect();
    const h = sr.bottom - pr.top;
    ui.panelH = h > 60 ? h : 0;
    document.documentElement.style.setProperty('--panel-h', Math.round(ui.panelH) + 'px');
    resizeSwingView();
  }

  // ---------- 골퍼 선택 UI ----------
  function buildGolferUI() {
    const grid = $('golfer-grid');
    grid.innerHTML = '';
    GOLFER_ORDER.forEach(function (id) {
      const gd = GOLFERS[id];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'golfer-card';
      b.dataset.golfer = id;
      b.setAttribute('aria-label', gd.name + ' ' + gd.role);
      b.setAttribute('aria-pressed', 'false');
      const cv = document.createElement('canvas');
      cv.className = 'gc-av'; cv.width = 120; cv.height = 120;
      drawGolferPortrait(cv, gd);
      const nm = document.createElement('span'); nm.className = 'gc-name'; nm.textContent = gd.name;
      const rl = document.createElement('span'); rl.className = 'gc-role'; rl.textContent = gd.role;
      b.appendChild(cv); b.appendChild(nm); b.appendChild(rl);
      b.addEventListener('click', function () { window.BirdieAudio.ui(); setGolfer(id); });
      grid.appendChild(b);
    });
    const pg = $('golfer-pop-grid');
    pg.innerHTML = '';
    GOLFER_ORDER.forEach(function (id) {
      const gd = GOLFERS[id];
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'gp-item'; b.dataset.golfer = id;
      b.setAttribute('aria-label', gd.name);
      b.setAttribute('aria-pressed', 'false');
      const cv = document.createElement('canvas');
      cv.className = 'gc-av'; cv.width = 96; cv.height = 96;
      drawGolferPortrait(cv, gd);
      const nm = document.createElement('span'); nm.className = 'gc-name'; nm.textContent = gd.name;
      b.appendChild(cv); b.appendChild(nm);
      b.addEventListener('click', function () { window.BirdieAudio.ui(); setGolfer(id); closeGolferPop(); });
      pg.appendChild(b);
    });
  }

  function setGolfer(id) {
    if (!GOLFERS[id]) return;
    state.golfer = id;
    try { localStorage.setItem(STORE.golfer, id); } catch (e) {}
    updateGolferUI();
  }

  function updateGolferUI() {
    const gd = GOLFERS[state.golfer] || GOLFERS.pink;
    document.querySelectorAll('.golfer-card, .gp-item').forEach(function (b) {
      const on = b.dataset.golfer === state.golfer;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $('golfer-chip-name').textContent = gd.name;
    const svn = $('sv-name');
    if (svn) svn.textContent = gd.name;
    drawGolferPortrait($('golfer-chip-av'), gd);
  }

  function openGolferPop() {
    if (state.screen !== 'play' || state.phase !== 'aim' || state.sweep) return;
    if (!$('golfer-pop').hidden) { closeGolferPop(); return; }
    $('golfer-pop').hidden = false;
    $('btn-golfer').setAttribute('aria-expanded', 'true');
    window.BirdieAudio.ui();
  }
  function closeGolferPop() {
    const p = $('golfer-pop');
    if (!p || p.hidden) return;
    p.hidden = true;
    const b = $('btn-golfer');
    if (b) b.setAttribute('aria-expanded', 'false');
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
    refreshShotUI();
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
    if (state.sweep) return;              // 게이지 작동 중에는 클럽 변경 불가
    if (id === state.club && !!manual !== state.clubManual) { /* keep */ }
    state.club = id;
    state.clubManual = !!manual;
    // 클럽이 바뀌면 목표 파워를 핀까지 딱 맞게 다시 자동 세팅
    state.targetManual = false;
    state.targetPower = computeAutoPower();
    state.previewKey = '';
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

  function maybeShowHint() {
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
    cancelSweep();
    closeGolferPop();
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
    // 하단 스윙 패널을 가리지 않도록 가시 영역(He) 기준으로 프레이밍 + 위로 이동
    const panel = ui.panelH || 0;
    const He = Math.max(180, H - panel);
    const up = function (sc) { return panel / (2 * sc); };
    if (state.phase === 'flight' && state.shot) {
      // 샷 비행 중: 공을 부드럽게 따라가며 살짝 앞을 내다봄
      const sc = clamp(Math.min(W, He) / 110, 2.2, 8.5);
      const cur = ballGroundPos();
      const prev = sampleAtT(state.shot, state.shot.t - 0.12);
      let vx = cur.x - prev.x, vy = cur.y - prev.y;
      const vl = hypot(vx, vy) || 1;
      const lead = Math.min(vl * 1.5, 26);
      return { x: cur.x + (vx / vl) * lead, y: cur.y + (vy / vl) * lead + up(sc), scale: sc };
    }
    if (d <= 52) {
      const cx = (bp.x + cup.x) / 2, cy = (bp.y + cup.y) / 2;
      const dx = Math.abs(cup.x - bp.x), dy = Math.abs(cup.y - bp.y);
      let sc = Math.min((W * 0.72) / Math.max(16, dx + 14), (He * 0.55) / Math.max(10, dy + 12));
      sc = clamp(sc, 4.0, 34);
      return { x: cx, y: cy + up(sc), scale: sc };
    }
    // 중·장거리: 공과 컵을 한 화면에 담아 궤적 미리보기를 통째로 보여줌
    const dx = Math.abs(cup.x - bp.x), dy = Math.abs(cup.y - bp.y);
    const sc2 = clamp(Math.min((W * 0.8) / (dx + 30), (He * 0.68) / (dy + 26)), 1.25, 9);
    return { x: (bp.x + cup.x) / 2, y: (bp.y + cup.y) / 2 + up(sc2), scale: sc2 };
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
      const jj = state.shot && state.shot.judge;
      if (jj) {
        if (jj.verdict === 'perfect') A.sweet();
        else if (jj.verdict === 'good') A.good();
        else A.miss();
      }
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

    // 스윙 게이지(바늘 왕복) + 미리보기
    if (state.screen === 'play' && state.phase === 'aim') {
      if (state.sweep) {
        state.sweep.t += dt;
        state.sweep.power = needleAt(state.sweep.t);
        const backMax = state.club === 'PT' ? BACK_ANGLE_PT : BACK_ANGLE;
        state.swing.mode = 'back';
        state.swing.angle = backMax * (0.5 - 0.5 * Math.cos(Math.PI * state.sweep.power));
        $('gauge-needle').style.left = (state.sweep.power * 100).toFixed(2) + '%';
      }
      const k0 = state.previewKey;
      currentPreview();
      if (state.previewKey !== k0) refreshShotUI();
    }
    updateSwing(dt, now);
    if (state.flash) { state.flash.t += dt; if (state.flash.t > 0.6) state.flash = null; }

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
      } else if (p.shape === 'star') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        const r = p.r * 1.5;
        ctx.beginPath();
        ctx.moveTo(0, -r); ctx.lineTo(r * 0.32, -r * 0.32); ctx.lineTo(r, 0); ctx.lineTo(r * 0.32, r * 0.32);
        ctx.lineTo(0, r); ctx.lineTo(-r * 0.32, r * 0.32); ctx.lineTo(-r, 0); ctx.lineTo(-r * 0.32, -r * 0.32);
        ctx.closePath(); ctx.fill();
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

    // ---- 10.5) 골퍼 아바타 (공 옆 · 조준 방향으로 회전)
    drawGolfer(now);

    // ---- 11) 공
    if (!(state.phase === 'celebrate')) drawBall();

    // ---- 11.5) 정타 플래시
    drawFlash();

    // ---- 11.8) 골퍼 스윙 뷰 (풀바디 카드)
    drawSwingView(now);

    // ---- 12) 미니맵
    if (state.screen === 'play') drawMinimap(h, now);
  }

  // =========================================================================
  // 12.5 골퍼 스윙 뷰 — 풀바디 3/4 리어 뷰 카드 (선택한 골퍼가 실제로 스윙·타격)
  // =========================================================================
  let svCtx = null, svW = 0, svH = 0;
  function resizeSwingView() {
    const el = $('swingview'), cv = $('sv-canvas');
    if (!el || !cv) return;
    if (!svCtx) svCtx = cv.getContext('2d');
    if (document.body.classList.contains('home-mode')) return;
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 20) return;
    const dpr = clamp(window.devicePixelRatio || 1, 1, 2.5);
    svW = Math.round(r.width); svH = Math.round(r.height);
    cv.width = Math.round(svW * dpr); cv.height = Math.round(svH * dpr);
    cv.style.width = svW + 'px'; cv.style.height = svH + 'px';
    svCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawSwingView(now) {
    const el = $('swingview');
    if (!el || !svCtx || svW < 20) return;
    if (el.classList.contains('hide')) return;
    const c = svCtx, W = svW, H = svH;
    const gd = GOLFERS[state.golfer] || GOLFERS.pink;
    const isPutt = state.club === 'PT';
    const tms = now / 1000;

    // ---- 배경: 하늘 · 해 · 구름 · 언덕 · 페어웨이 ----
    const hor = Math.round(H * 0.40);
    let g = c.createLinearGradient(0, 0, 0, hor);
    g.addColorStop(0, '#4fa8e0'); g.addColorStop(0.6, '#8fcfef'); g.addColorStop(1, '#e2f4ff');
    c.fillStyle = g; c.fillRect(0, 0, W, hor);
    const sunX = W * 0.80, sunY = hor * 0.36, sunR = H * 0.075;
    c.beginPath(); c.arc(sunX, sunY, sunR * 1.9, 0, TAU); c.fillStyle = 'rgba(255,246,200,0.28)'; c.fill();
    c.beginPath(); c.arc(sunX, sunY, sunR, 0, TAU); c.fillStyle = '#fff3c4'; c.fill();
    c.fillStyle = 'rgba(255,255,255,0.85)';
    [[0.16, 0.16, 0.055], [0.24, 0.19, 0.045], [0.20, 0.13, 0.05]].forEach(function (q) {
      c.beginPath(); c.arc(W * q[0], H * q[1], H * q[2], 0, TAU); c.fill();
    });
    [[0.55, 0.10, 0.035], [0.60, 0.115, 0.03]].forEach(function (q) {
      c.beginPath(); c.arc(W * q[0], H * q[1], H * q[2], 0, TAU); c.fill();
    });
    c.fillStyle = '#4a9d61';
    c.beginPath(); c.moveTo(0, hor); c.quadraticCurveTo(W * 0.2, hor - H * 0.10, W * 0.45, hor);
    c.quadraticCurveTo(W * 0.7, hor - H * 0.13, W, hor - H * 0.03); c.lineTo(W, hor + 2); c.lineTo(0, hor + 2); c.closePath(); c.fill();
    c.fillStyle = '#3a8a54';
    [[0.06, 0.035], [0.93, 0.045], [0.30, 0.025], [0.72, 0.03]].forEach(function (tr) {
      c.beginPath(); c.arc(W * tr[0], hor - H * 0.02, H * tr[1], 0, TAU); c.fill();
    });
    g = c.createLinearGradient(0, hor, 0, H);
    g.addColorStop(0, '#6cc57f'); g.addColorStop(0.4, '#52b166'); g.addColorStop(1, '#3b9455');
    c.fillStyle = g; c.fillRect(0, hor, W, H - hor);
    c.save();
    c.globalAlpha = 0.16;
    for (let i = -2; i <= 4; i++) {
      c.beginPath();
      c.moveTo(W * 0.5 + i * W * 0.09, hor);
      c.lineTo(W * 0.5 + i * W * 0.09 + W * 0.045, hor);
      c.lineTo(W * 0.5 + i * W * 0.30 + W * 0.14, H);
      c.lineTo(W * 0.5 + i * W * 0.30 - W * 0.14, H);
      c.closePath(); c.fillStyle = '#d8f5c8'; c.fill();
    }
    c.restore();
    // 먼 깃발
    const fx = W * 0.74, fy = hor + H * 0.04;
    c.strokeStyle = '#f5f5ee'; c.lineWidth = Math.max(1.4, H * 0.008); c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx, fy - H * 0.09); c.stroke();
    c.fillStyle = '#e63946'; c.beginPath(); c.moveTo(fx, fy - H * 0.09); c.lineTo(fx + H * 0.055, fy - H * 0.072); c.lineTo(fx, fy - H * 0.052); c.closePath(); c.fill();

    // ---- 골퍼 스케일/위치 ----
    const s = (H * 0.72) / 100;
    const gy = H * 0.88;
    const cx = W * 0.45;
    const U = function (x, y) { return { x: cx + x * s, y: gy + y * s }; };

    // 스윙 각도 → 클럽 방향 α (화면각: 0=오른쪽, +아래)
    const th = state.swing.angle;
    const Bmax = isPutt ? BACK_ANGLE_PT : BACK_ANGLE;
    const Fmax = isPutt ? -FOLLOW_ANGLE_PT : -FOLLOW_ANGLE;
    const addrA = 70 * Math.PI / 180;
    const spanBack = (isPutt ? 40 : 130) * Math.PI / 180;
    const spanFollow = (isPutt ? 40 : 190) * Math.PI / 180;
    const alpha = th >= 0 ? addrA - (th / Bmax) * spanBack : addrA + (-th / Fmax) * spanFollow;
    const b = th > 0 ? clamp(th / Bmax, 0, 1) : 0;
    const f = th < 0 ? clamp(-th / Fmax, 0, 1) : 0;
    const shift = (3.5 * b - 4.5 * f) * s;
    const turn = (-0.16 * b + 0.14 * f);

    const C0 = { x: cx + shift, y: gy - 70 * s };
    const rr = (24 - 8 * b + 3 * Math.sin(f * Math.PI)) * s;
    const beta = alpha - 0.30;
    const HX = C0.x + rr * Math.cos(beta), HY = C0.y + rr * Math.sin(beta);
    const clubLen = (isPutt ? 34 : 44) * s;
    const CHX = HX + clubLen * Math.cos(alpha), CHY = HY + clubLen * Math.sin(alpha);

    // ---- 그림자 ----
    c.beginPath(); c.ellipse(cx + shift, gy + 2.5 * s, 22 * s, 5.5 * s, 0, 0, TAU);
    c.fillStyle = 'rgba(0,0,0,0.26)'; c.fill();

    // ---- 신발 ----
    [-8.4, 8.4].forEach(function (fx2) {
      const p = U(fx2 + (b - f) * 1.5, -3.2);
      c.beginPath(); c.ellipse(p.x, p.y, 6.4 * s, 3.2 * s, 0, 0, TAU);
      c.fillStyle = gd.shoes; c.fill();
      c.lineWidth = 0.55 * s; c.strokeStyle = 'rgba(0,0,0,0.45)'; c.stroke();
      c.beginPath(); c.ellipse(p.x + 1.2 * s, p.y + 1.6 * s, 4.2 * s, 1.3 * s, 0, 0, TAU);
      c.fillStyle = gd.shoesSole; c.fill();
    });

    // ---- 다리 / 스커트 / 바지 ----
    if (gd.bottom === 'skirt') {
      [-7.6, 7.6].forEach(function (lx) {
        const a = U(lx, -32), bb = U(lx + (f - b) * 1.4, -6);
        roundRectPath(c, a.x - 3.0 * s, a.y, 6.0 * s, bb.y - a.y, 2.6 * s);
        c.fillStyle = gd.skin; c.fill();
        c.lineWidth = 0.45 * s; c.strokeStyle = 'rgba(0,0,0,0.22)'; c.stroke();
      });
      const wl = U(-9.2 + (b - f) * 1.2, -51), wr = U(9.2 + (b - f) * 1.2, -51);
      const hl = U(-16.5, -26), hr = U(16.5, -26);
      c.beginPath();
      c.moveTo(wl.x, wl.y); c.lineTo(wr.x, wr.y);
      c.quadraticCurveTo(hr.x + 2 * s, hr.y - 8 * s, hr.x, hr.y + 5 * s);
      c.quadraticCurveTo((hl.x + hr.x) / 2, hr.y + 8.5 * s, hl.x, hl.y + 5 * s);
      c.quadraticCurveTo(hl.x - 2 * s, hl.y - 8 * s, wl.x, wl.y);
      c.closePath();
      const sg = c.createLinearGradient(hl.x, hl.y, hr.x, hr.y);
      sg.addColorStop(0, gd.bottomColor); sg.addColorStop(1, gd.bottomShade);
      c.fillStyle = sg; c.fill();
      c.lineWidth = 0.8 * s; c.strokeStyle = 'rgba(0,0,0,0.38)'; c.stroke();
      for (let k = -2; k <= 2; k++) {
        const a = U(k * 3.4 + (b - f) * 1.2, -50), bpt = U(k * 6.4, -25 + Math.abs(k) * 1.0);
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(bpt.x, bpt.y);
        c.strokeStyle = 'rgba(0,0,0,0.16)'; c.lineWidth = 0.9 * s; c.stroke();
      }
    } else {
      [-7.4, 7.4].forEach(function (lx) {
        const top = U(lx + (b - f) * 1.0, -50), bot = U(lx + (f - b) * 1.6, -5);
        c.beginPath();
        c.moveTo(top.x - 6.2 * s, top.y); c.lineTo(top.x + 6.2 * s, top.y);
        c.lineTo(bot.x + 5.0 * s, bot.y); c.lineTo(bot.x - 5.0 * s, bot.y);
        c.closePath();
        const pg = c.createLinearGradient(top.x - 6 * s, 0, top.x + 6 * s, 0);
        pg.addColorStop(0, gd.bottomShade); pg.addColorStop(0.5, gd.bottomColor); pg.addColorStop(1, gd.bottomShade);
        c.fillStyle = pg; c.fill();
        c.lineWidth = 0.8 * s; c.strokeStyle = 'rgba(0,0,0,0.4)'; c.stroke();
      });
    }

    // ---- 몸통 (뒤에서 본 상의) ----
    c.save();
    c.translate(cx + shift, gy - 50 * s);
    c.rotate(turn * 0.5);
    c.translate(-(cx + shift), -(gy - 50 * s));
    const shL = U(-14.5, -74.5), shR = U(14.5, -74.5), waL = U(-9.6, -48), waR = U(9.6, -48);
    c.beginPath();
    c.moveTo(shL.x, shL.y);
    c.quadraticCurveTo(cx + shift, U(0, -78.5).y, shR.x, shR.y);
    c.quadraticCurveTo(shR.x + 1.2 * s, shR.y + 12 * s, waR.x, waR.y);
    c.quadraticCurveTo(cx + shift, waR.y + 2.6 * s, waL.x, waL.y);
    c.quadraticCurveTo(shL.x - 1.2 * s, shL.y + 12 * s, shL.x, shL.y);
    c.closePath();
    const tg = c.createLinearGradient(shL.x, shL.y, shR.x, waR.y);
    tg.addColorStop(0, gd.topLight); tg.addColorStop(0.45, gd.top); tg.addColorStop(1, gd.topShade);
    c.fillStyle = tg; c.fill();
    c.lineWidth = 0.9 * s; c.strokeStyle = 'rgba(0,0,0,0.38)'; c.stroke();
    if (gd.collar) {
      const cc = U(0, -74.5);
      c.beginPath(); c.ellipse(cc.x, cc.y + 0.5 * s, 5.4 * s, 2.4 * s, 0, 0, TAU);
      c.fillStyle = gd.collar; c.fill();
      c.lineWidth = 0.55 * s; c.strokeStyle = 'rgba(0,0,0,0.25)'; c.stroke();
    } else {
      const cc = U(0, -75);
      c.beginPath(); c.arc(cc.x, cc.y, 5.2 * s, 0.1 * Math.PI, 0.9 * Math.PI);
      c.strokeStyle = gd.topShade; c.lineWidth = 1.8 * s; c.stroke();
    }
    c.beginPath(); c.moveTo(cx + shift, shL.y + 4 * s); c.lineTo(cx + shift, waR.y - 2 * s);
    c.strokeStyle = 'rgba(0,0,0,0.08)'; c.lineWidth = 1.0 * s; c.stroke();
    c.restore();

    // ---- 머리 (뒤 3/4 뷰) ----
    const hx = cx + shift + turn * 26 * s, hy = gy - 87 * s;
    c.save();
    c.translate(hx, hy);
    c.rotate(turn * 0.6);
    c.fillStyle = gd.skinShade; c.fillRect(-3.6 * s, 5.2 * s, 7.2 * s, 6.5 * s);
    c.beginPath(); c.arc(0, 0, 8.6 * s, 0, TAU);
    const fg2 = c.createRadialGradient(2.4 * s, -2.4 * s, 0.8 * s, 0, 0, 9.4 * s);
    fg2.addColorStop(0, '#ffe7cf'); fg2.addColorStop(0.55, gd.skin); fg2.addColorStop(1, gd.skinShade);
    c.fillStyle = fg2; c.fill();
    c.lineWidth = 0.9 * s; c.strokeStyle = 'rgba(0,0,0,0.38)'; c.stroke();
    c.beginPath(); c.arc(6.9 * s, 1.2 * s, 1.8 * s, 0, TAU); c.fillStyle = gd.skinShade; c.fill();

    if (gd.hairStyle === 'ponytail') {
      c.beginPath(); c.arc(0, 0.4 * s, 9.2 * s, 0, TAU); c.fillStyle = gd.hair; c.fill();
      c.lineWidth = 0.9 * s; c.strokeStyle = 'rgba(0,0,0,0.4)'; c.stroke();
      c.beginPath(); c.ellipse(4.2 * s, -4.6 * s, 4.6 * s, 3.4 * s, 0.5, 0, TAU); c.fillStyle = gd.hair; c.fill();
      c.beginPath(); c.arc(0, 0.6 * s, 8.7 * s, -0.35 * Math.PI, 0.35 * Math.PI);
      c.strokeStyle = gd.accent; c.lineWidth = 1.8 * s; c.stroke();
    } else if (gd.hairStyle === 'bun') {
      c.beginPath(); c.arc(0, 0.4 * s, 9.3 * s, 0, TAU); c.fillStyle = gd.hair; c.fill();
      c.lineWidth = 0.9 * s; c.strokeStyle = 'rgba(0,0,0,0.4)'; c.stroke();
      c.beginPath(); c.arc(-1.0 * s, 6.4 * s, 4.4 * s, 0, TAU); c.fillStyle = gd.hair; c.fill();
      c.lineWidth = 0.8 * s; c.strokeStyle = 'rgba(0,0,0,0.35)'; c.stroke();
    } else {
      c.beginPath(); c.arc(0, 0.4 * s, 9.0 * s, 0, TAU); c.fillStyle = gd.hair; c.fill();
      c.lineWidth = 0.9 * s; c.strokeStyle = 'rgba(0,0,0,0.4)'; c.stroke();
    }
    if (gd.hat === 'cap') {
      c.beginPath(); c.ellipse(0, -2.6 * s, 10.0 * s, 8.6 * s, 0, Math.PI, TAU); c.closePath();
      const cg = c.createLinearGradient(0, -11 * s, 0, 3 * s);
      cg.addColorStop(0, '#ffffff'); cg.addColorStop(0.6, gd.hatColor); cg.addColorStop(1, '#bcc6d2');
      c.fillStyle = cg; c.fill();
      c.lineWidth = 0.95 * s; c.strokeStyle = 'rgba(0,0,0,0.42)'; c.stroke();
      c.beginPath(); c.ellipse(1.2 * s, -0.4 * s, 11.2 * s, 2.9 * s, 0, 0, Math.PI); c.closePath();
      c.fillStyle = '#eef2f7'; c.fill();
      c.lineWidth = 0.9 * s; c.strokeStyle = 'rgba(0,0,0,0.42)'; c.stroke();
      c.beginPath(); c.ellipse(0, 3.4 * s, 7.6 * s, 3.6 * s, 0, 0, Math.PI); c.fillStyle = gd.hair; c.fill();
      c.beginPath(); c.arc(0, -10.2 * s, 1.1 * s, 0, TAU); c.fillStyle = '#a7b2bf'; c.fill();
      c.beginPath(); c.moveTo(0, -10.2 * s); c.lineTo(0, -2.6 * s);
      c.strokeStyle = 'rgba(0,0,0,0.16)'; c.lineWidth = 0.7 * s; c.stroke();
    } else if (gd.hat === 'visor') {
      c.beginPath(); c.ellipse(0, -2.2 * s, 9.8 * s, 3.0 * s, 0, 0, TAU);
      c.fillStyle = gd.hatColor; c.fill();
      c.lineWidth = 0.8 * s; c.strokeStyle = 'rgba(0,0,0,0.35)'; c.stroke();
      c.beginPath(); c.ellipse(0.8 * s, -0.8 * s, 11.0 * s, 2.6 * s, 0, 0, Math.PI); c.closePath();
      c.fillStyle = '#f2f5f8'; c.fill(); c.stroke();
      c.beginPath(); c.ellipse(0, -4.6 * s, 7.0 * s, 4.6 * s, 0, Math.PI, TAU); c.closePath(); c.fillStyle = gd.hair; c.fill();
    } else {
      c.beginPath(); c.arc(0, -0.6 * s, 9.2 * s, -0.42 * Math.PI, 0.42 * Math.PI);
      c.strokeStyle = gd.accent; c.lineWidth = 1.9 * s; c.stroke();
    }
    if (gd.hairStyle === 'ponytail') {
      const sway = Math.sin(tms * 3.4) * 1.6 + (state.swing.mode === 'thru' ? 3.5 : 0) + b * 2.0 - f * 1.0;
      c.beginPath();
      c.moveTo(-3.6 * s, 6.0 * s);
      c.quadraticCurveTo(-6.5 * s + sway * s, 14 * s, -3.0 * s + sway * s * 1.6, 25 * s);
      c.quadraticCurveTo(0.5 * s + sway * s, 29 * s, 2.6 * s + sway * s * 1.2, 24 * s);
      c.quadraticCurveTo(2.6 * s + sway * s * 0.4, 14 * s, 3.0 * s, 6.0 * s);
      c.closePath();
      c.fillStyle = gd.hair; c.fill();
      c.lineWidth = 0.8 * s; c.strokeStyle = 'rgba(0,0,0,0.4)'; c.stroke();
      c.beginPath(); c.moveTo(-1.6 * s, 8.5 * s); c.quadraticCurveTo(-2.4 * s + sway * s * 0.5, 16 * s, -0.4 * s + sway * s, 23 * s);
      c.strokeStyle = gd.hairLight; c.lineWidth = 1.0 * s; c.stroke();
      c.beginPath(); c.arc(0, 6.4 * s, 2.2 * s, 0, TAU); c.fillStyle = gd.accent; c.fill();
    }
    c.restore();

    // ---- 스윙 궤적 잔상 ----
    if (state.swing.mode === 'thru') {
      const sw = state.swing;
      const k = 1 - clamp(sw.t / sw.dur, 0, 1);
      const rArc = Math.hypot(CHX - C0.x, CHY - C0.y);
      c.beginPath(); c.arc(C0.x, C0.y, rArc, alpha, alpha + 0.85);
      c.strokeStyle = 'rgba(255,255,255,' + (0.7 * k).toFixed(3) + ')';
      c.lineWidth = (7 * k + 1.5) * s * 0.5; c.lineCap = 'round'; c.stroke();
    }

    // ---- 팔 + 장갑 ----
    const armW = 5.0 * s;
    const shLa = { x: cx + shift - 12.6 * s, y: gy - 72 * s };
    const shRa = { x: cx + shift + 12.6 * s, y: gy - 72 * s };
    [[shLa, -1], [shRa, 1]].forEach(function (pair) {
      const S0 = pair[0], sgn = pair[1];
      const ex = (S0.x + HX) / 2 + sgn * 3.0 * s, ey = (S0.y + HY) / 2 + 1.5 * s;
      c.beginPath(); c.moveTo(S0.x, S0.y); c.quadraticCurveTo(ex, ey, HX, HY);
      c.lineWidth = armW + 1.2 * s; c.strokeStyle = 'rgba(0,0,0,0.32)'; c.lineCap = 'round'; c.stroke();
      c.lineWidth = armW;
      c.strokeStyle = (gd.sleeves === 'long') ? gd.arm : gd.skin; c.stroke();
      if (gd.sleeves === 'short') {
        const qx = S0.x + (HX - S0.x) * 0.34, qy = S0.y + (HY - S0.y) * 0.34;
        c.beginPath(); c.moveTo(S0.x, S0.y); c.lineTo(qx, qy);
        c.lineWidth = armW + 1.6 * s; c.strokeStyle = gd.top; c.stroke();
      } else {
        c.beginPath(); c.arc(S0.x, S0.y, 3.2 * s, 0, TAU); c.fillStyle = gd.arm; c.fill();
        c.lineWidth = 0.7 * s; c.strokeStyle = 'rgba(0,0,0,0.3)'; c.stroke();
      }
    });
    // 장갑(그립 잡은 두 손)
    c.beginPath(); c.arc(HX, HY, 3.9 * s, 0, TAU); c.fillStyle = '#ffffff'; c.fill();
    c.lineWidth = 0.85 * s; c.strokeStyle = 'rgba(0,0,0,0.42)'; c.stroke();
    c.beginPath(); c.arc(HX - 1.0 * s, HY - 1.0 * s, 1.4 * s, 0, TAU); c.fillStyle = 'rgba(0,0,0,0.1)'; c.fill();

    // ---- 클럽 ----
    const dl = Math.hypot(CHX - HX, CHY - HY) || 1;
    const ux2 = (CHX - HX) / dl, uy2 = (CHY - HY) / dl;
    c.beginPath(); c.moveTo(HX, HY); c.lineTo(CHX, CHY);
    c.lineWidth = 3.2 * s; c.strokeStyle = 'rgba(0,0,0,0.32)'; c.stroke();
    c.lineWidth = 2.0 * s; c.strokeStyle = '#eef2f6'; c.stroke();
    c.beginPath(); c.moveTo(HX, HY); c.lineTo(HX - ux2 * 4.4 * s, HY - uy2 * 4.4 * s);
    c.lineWidth = 3.0 * s; c.strokeStyle = '#23262b'; c.stroke();
    c.save();
    c.translate(CHX, CHY); c.rotate(alpha);
    if (isPutt) {
      roundRectPath(c, -2.2 * s, -5.6 * s, 4.4 * s, 11.2 * s, 1.4 * s);
      c.fillStyle = '#dde3e9'; c.fill();
      c.lineWidth = 0.75 * s; c.strokeStyle = 'rgba(0,0,0,0.5)'; c.stroke();
      c.beginPath(); c.moveTo(-0.4 * s, -4.6 * s); c.lineTo(-0.4 * s, 4.6 * s);
      c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 0.9 * s; c.stroke();
    } else if (state.club === 'W1') {
      c.beginPath(); c.ellipse(0.4 * s, 0, 3.0 * s, 4.6 * s, 0, 0, TAU);
      const hg = c.createLinearGradient(-3 * s, -4 * s, 3 * s, 4 * s);
      hg.addColorStop(0, '#616b78'); hg.addColorStop(0.5, '#2c323a'); hg.addColorStop(1, '#14171b');
      c.fillStyle = hg; c.fill();
      c.lineWidth = 0.7 * s; c.strokeStyle = 'rgba(0,0,0,0.55)'; c.stroke();
    } else {
      c.beginPath(); c.ellipse(0.3 * s, 0, 2.4 * s, 3.5 * s, 0, 0, TAU);
      const hg = c.createLinearGradient(-3 * s, -3 * s, 3 * s, 3 * s);
      hg.addColorStop(0, '#f6f9fb'); hg.addColorStop(0.5, '#c4cdd6'); hg.addColorStop(1, '#77818d');
      c.fillStyle = hg; c.fill();
      c.lineWidth = 0.7 * s; c.strokeStyle = 'rgba(0,0,0,0.5)'; c.stroke();
    }
    c.restore();

    // ---- 티 & 공 (어드레스 위치 = 클럽 헤드 위치) ----
    const addrR = 24 * s;
    const addrBeta = addrA - 0.30;
    const addrHX = cx + addrR * Math.cos(addrBeta), addrHY = (gy - 70 * s) + addrR * Math.sin(addrBeta);
    const ballX = addrHX + clubLen * Math.cos(addrA), ballY = addrHY + clubLen * Math.sin(addrA);
    const BR = 3.4 * s;
    c.fillStyle = '#f3f4ef';
    c.fillRect(ballX - 0.7 * s, ballY + BR * 0.6, 1.4 * s, 4.2 * s);

    const flying = state.phase === 'flight' && state.shot;
    if (flying) {
      const ft = state.shot.t;
      const p = clamp(ft / 1.0, 0, 1);
      if (p < 1) {
        const bp = { x: ballX + (W * 0.88 - ballX) * Math.pow(p, 0.85), y: ballY - (ballY - H * 0.04) * (1 - Math.pow(1 - p, 2)) };
        c.beginPath(); c.moveTo(ballX, ballY);
        c.quadraticCurveTo(ballX + (W * 0.88 - ballX) * 0.45, ballY - (ballY - H * 0.04) * 0.75, bp.x, bp.y);
        c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 1.6; c.setLineDash([4, 4]); c.stroke(); c.setLineDash([]);
        const rr2 = BR * (1 - 0.55 * p);
        c.beginPath(); c.arc(bp.x, bp.y, rr2, 0, TAU);
        c.fillStyle = '#ffffff'; c.fill();
        c.lineWidth = 0.9; c.strokeStyle = 'rgba(20,50,32,0.5)'; c.stroke();
      }
      if (ft < 0.32) {
        const k = ft / 0.32;
        c.beginPath(); c.arc(ballX, ballY, BR * (1.5 + k * 5.5), 0, TAU);
        c.strokeStyle = 'rgba(255,214,102,' + ((1 - k) * 0.95).toFixed(3) + ')';
        c.lineWidth = 3 * (1 - k) + 0.6; c.stroke();
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU + 0.4;
          const rd = BR * (1.4 + k * 4.6);
          c.beginPath(); c.arc(ballX + Math.cos(a) * rd, ballY + Math.sin(a) * rd * 0.8 - k * 6, Math.max(0.6, BR * 0.28 * (1 - k)), 0, TAU);
          c.fillStyle = i % 2 ? '#ffd666' : '#fff6c8'; c.fill();
        }
      }
    } else if (state.phase !== 'celebrate') {
      c.beginPath(); c.arc(ballX, ballY, BR, 0, TAU);
      const bg3 = c.createRadialGradient(ballX - BR * 0.35, ballY - BR * 0.4, BR * 0.1, ballX, ballY, BR);
      bg3.addColorStop(0, '#ffffff'); bg3.addColorStop(0.7, '#eef1ec'); bg3.addColorStop(1, '#c1ccc4');
      c.fillStyle = bg3; c.fill();
      c.lineWidth = 0.9; c.strokeStyle = 'rgba(20,50,32,0.55)'; c.stroke();
    }
  }

  function drawFlash() {
    if (!state.flash) return;
    const k = clamp(state.flash.t / 0.55, 0, 1);
    const pf = W2S(state.flash.x, state.flash.y);
    if (k >= 1) return;
    ctx.beginPath(); ctx.arc(pf.x, pf.y, 10 + k * 70, 0, TAU);
    ctx.strokeStyle = 'rgba(255,214,102,' + (1 - k).toFixed(3) + ')';
    ctx.lineWidth = 5 * (1 - k) + 1; ctx.stroke();
    ctx.beginPath(); ctx.arc(pf.x, pf.y, 10 + k * 34, 0, TAU);
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.8 * (1 - k)).toFixed(3) + ')';
    ctx.lineWidth = 3 * (1 - k) + 0.5; ctx.stroke();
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
    ctx.setLineDash([3, 7]); ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(255,255,255,0.30)';
    ctx.beginPath(); ctx.moveTo(ballS.x, ballS.y); ctx.lineTo(cupS.x, cupS.y); ctx.stroke();
    ctx.restore();

    // 정타 기준 예상 궤적 (조준 방향 + 목표 파워)
    const prev = currentPreview();
    if (prev) drawPreview(prev, now);

    // 조준 방향 화살표
    const ax = Math.cos(state.aimDir), ay = Math.sin(state.aimDir);
    const len = 34 + (state.sweep ? Math.sin(now * 0.02) * 2.5 : 0);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 5.5;
    ctx.beginPath(); ctx.moveTo(ballS.x + ax * 14, ballS.y + ay * 14); ctx.lineTo(ballS.x + ax * len, ballS.y + ay * len); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(ballS.x + ax * 14, ballS.y + ay * 14); ctx.lineTo(ballS.x + ax * len, ballS.y + ay * len); ctx.stroke();
    const hx = ballS.x + ax * len, hy = ballS.y + ay * len;
    ctx.beginPath();
    ctx.moveTo(hx + ax * 9, hy + ay * 9);
    ctx.lineTo(hx - ax * 1.5 - ay * 6.5, hy - ay * 1.5 + ax * 6.5);
    ctx.lineTo(hx - ax * 1.5 + ay * 6.5, hy - ay * 1.5 - ax * 6.5);
    ctx.closePath(); ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill();
    ctx.restore();

    // 공 주변 펄스 링
    const pr = 15 + Math.sin(now * 0.005) * 3;
    ctx.beginPath(); ctx.arc(ballS.x, ballS.y, pr, 0, TAU);
    ctx.strokeStyle = state.sweep ? 'rgba(255,214,102,0.9)' : 'rgba(255,255,255,0.55)';
    ctx.lineWidth = state.sweep ? 2.2 : 1.6; ctx.stroke();
  }

  // ---------- 골퍼 아바타 (탑다운 2.5D · 조준 방향으로 회전) ----------
  function golferMetrics() {
    const u = clamp(Math.min(view.w, view.h) / 230, 1.45, 2.4);
    const isPutt = state.club === 'PT';
    return {
      u: u,
      isPutt: isPutt,
      R: isPutt ? 15.0 : 19.5,          // 피벗(어깨) → 클럽 헤드
      rHands: isPutt ? 10.0 : 13.0,
      torsoX: -25.0
    };
  }

  function drawGolfer(now) {
    const h = state.hole;
    if (state.screen !== 'play' || !h || state.phase === 'celebrate') return;
    const gd = GOLFERS[state.golfer] || GOLFERS.pink;
    const pos = (state.phase === 'flight' && state.shot) ? state.lastShotPos : state.ball;
    const s = W2S(pos.x, pos.y);
    const gm = golferMetrics();
    const u = gm.u, R = gm.R, rHands = gm.rHands;
    const px = -R;
    const th = state.swing.angle;
    const cosT = Math.cos(th), sinT = Math.sin(th);
    const hx = px + R * cosT, hy = R * sinT;           // 클럽 헤드
    const gx = px + rHands * cosT, gy = rHands * sinT;  // 그립(손)
    const twist = clamp(th, -rad(130), rad(205)) * 0.1;
    const wag = (state.swing.mode === 'address') ? Math.sin(now * 0.0021) * 0.5 : 0;
    const headX = -16.0, headY = 0, HR = 7.0;

    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(state.aimDir);
    ctx.scale(u, u);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 1) 그림자
    ctx.beginPath(); ctx.ellipse(-22, 3.6, 24.5, 15.0, 0, 0, TAU);
    ctx.fillStyle = 'rgba(0,0,0,0.26)'; ctx.fill();

    // 2) 신발
    [-7.0, 7.0].forEach(function (sy) {
      ctx.beginPath(); ctx.ellipse(-6.6, sy, 4.6, 3.0, 0, 0, TAU);
      ctx.fillStyle = gd.shoes; ctx.fill();
      ctx.lineWidth = 0.7; ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-3.8, sy, 1.8, 2.4, 0, 0, TAU);
      ctx.fillStyle = gd.shoesSole; ctx.fill();
    });

    // 3) 하의 (스커트 / 바지)
    if (gd.bottom === 'skirt') {
      // 다리
      [-6.4, 6.4].forEach(function (sy) {
        roundRectPath(ctx, -19, sy - 2.4, 13.5, 4.8, 2.4);
        ctx.fillStyle = gd.skin; ctx.fill();
        ctx.lineWidth = 0.6; ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.stroke();
      });
      // 플리츠 스커트
      ctx.beginPath(); ctx.ellipse(-30.0, 0, 13.2, 15.2, 0, 0, TAU);
      const sg = ctx.createLinearGradient(-45, -13, -14, 13);
      sg.addColorStop(0, gd.bottomShade); sg.addColorStop(0.45, gd.bottomColor); sg.addColorStop(1, gd.bottomColor);
      ctx.fillStyle = sg; ctx.fill();
      ctx.lineWidth = 1.0; ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.stroke();
      for (let k = -3; k <= 3; k++) {
        ctx.beginPath();
        ctx.moveTo(-19.0, k * 2.0);
        ctx.lineTo(-43.2, k * 5.4);
        ctx.strokeStyle = 'rgba(0,0,0,0.16)'; ctx.lineWidth = 1.0; ctx.stroke();
      }
      ctx.beginPath(); ctx.ellipse(-30.0, 0, 11.0, 12.9, 0, Math.PI * 0.58, Math.PI * 1.42);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.3; ctx.stroke();
    } else {
      // 바지: 두 다리 + 가랑이 틈
      [-7.1, 7.1].forEach(function (sy) {
        roundRectPath(ctx, -40, sy - 5.6, 35, 11.2, 5.6);
        const pg = ctx.createLinearGradient(-40, sy - 6, -5, sy + 6);
        pg.addColorStop(0, gd.bottomShade); pg.addColorStop(0.55, gd.bottomColor); pg.addColorStop(1, gd.bottomColor);
        ctx.fillStyle = pg; ctx.fill();
        ctx.lineWidth = 1.0; ctx.strokeStyle = 'rgba(0,0,0,0.42)'; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-36, sy); ctx.lineTo(-11, sy);
        ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1.1; ctx.stroke();
      });
      ctx.beginPath(); ctx.moveTo(-39, 0); ctx.lineTo(-22, 0);
      ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.5; ctx.stroke();
    }

    // 4) 상체 + 머리 (스윙 토크만큼 살짝 회전)
    ctx.save();
    ctx.translate(-29, wag);
    ctx.rotate(twist);
    ctx.translate(29, 0);

    // 몸통 (하의 위로 드리우는 그림자 → 2.5D 입체감)
    ctx.beginPath(); ctx.ellipse(-24.0, 1.8, 12.5, 13.2, 0, 0, TAU);
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(-25.0, 0, 10.2, 11.8, 0, 0, TAU);
    const tg = ctx.createLinearGradient(-35, -12, -15, 12);
    tg.addColorStop(0, gd.topShade); tg.addColorStop(0.42, gd.top); tg.addColorStop(1, gd.topLight);
    ctx.fillStyle = tg; ctx.fill();
    ctx.lineWidth = 1.1; ctx.strokeStyle = 'rgba(0,0,0,0.42)'; ctx.stroke();
    // 어깨 하이라이트
    ctx.beginPath(); ctx.ellipse(-28.5, -6.4, 4.4, 2.2, -0.5, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(-28.5, 6.4, 4.4, 2.2, 0.5, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();

    // 뒤머리 (포니테일 / 똥머리)
    if (gd.hairStyle === 'ponytail') {
      const sway = Math.sin(now * 0.0032) * 1.6 + clamp(th * 0.5, -2.6, 2.6);
      const x0 = headX - HR + 1.4, pl = 16.0;
      ctx.beginPath();
      ctx.moveTo(x0, -3.6);
      ctx.quadraticCurveTo(x0 - pl * 0.55, -5.0 + sway * 0.4, x0 - pl * 0.95, -1.4 + sway);
      ctx.quadraticCurveTo(x0 - pl * 0.6, 2.0 + sway * 0.5, x0, 3.6);
      ctx.closePath(); ctx.fillStyle = gd.hair; ctx.fill();
      ctx.lineWidth = 0.7; ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x0 - 1.4, -1.6);
      ctx.quadraticCurveTo(x0 - pl * 0.5, -2.6 + sway * 0.3, x0 - pl * 0.85, -0.9 + sway * 0.9);
      ctx.lineWidth = 1.4; ctx.strokeStyle = gd.hairLight; ctx.stroke();
      ctx.beginPath(); ctx.arc(x0 - 1.2, 0, 2.0, 0, TAU); ctx.fillStyle = gd.accent; ctx.fill();
    } else if (gd.hairStyle === 'bun') {
      ctx.beginPath(); ctx.arc(headX - HR + 0.6, 0, 4.4, 0, TAU);
      ctx.fillStyle = gd.hair; ctx.fill();
      ctx.lineWidth = 0.7; ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(headX - HR - 0.5, -1.3, 1.6, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fill();
    }

    // 머리 아래 그림자 + 얼굴
    ctx.beginPath(); ctx.arc(headX - 1.4, 2.0, HR + 2.2, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fill();
    ctx.beginPath(); ctx.arc(headX - 3.6, 0, 5.4, 0, TAU); ctx.fillStyle = gd.skinShade; ctx.fill();
    ctx.beginPath(); ctx.arc(headX, headY, HR, 0, TAU);
    const fg = ctx.createRadialGradient(headX - 2.4, headY - 2.4, 1.0, headX, headY, HR + 1.2);
    fg.addColorStop(0, '#ffe7cf'); fg.addColorStop(0.55, gd.skin); fg.addColorStop(1, gd.skinShade);
    ctx.fillStyle = fg; ctx.fill();
    ctx.lineWidth = 1.1; ctx.strokeStyle = 'rgba(0,0,0,0.42)'; ctx.stroke();

    // 모자 / 썬바이저 / 민머리 스타일
    if (gd.hat === 'visor') {
      // 흰 썬바이저: 머리띠 밴드 + 앞챙
      ctx.beginPath(); ctx.ellipse(headX + 0.4, headY, HR - 0.4, HR - 0.4, 0, 0, TAU);
      ctx.strokeStyle = gd.hatColor; ctx.lineWidth = 4.4; ctx.stroke();
      ctx.lineWidth = 0.9; ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.arc(headX + 0.4, headY, HR + 1.8, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(headX + 0.4, headY, HR - 2.6, 0, TAU); ctx.stroke();
      // 앞챙
      ctx.beginPath(); ctx.ellipse(headX + 7.4, headY, 5.2, 6.2, 0, 0, TAU);
      const vg = ctx.createLinearGradient(headX + 2, -6, headX + 13, 6);
      vg.addColorStop(0, '#ffffff'); vg.addColorStop(1, '#c9d2de');
      ctx.fillStyle = vg; ctx.fill();
      ctx.lineWidth = 0.9; ctx.strokeStyle = 'rgba(0,0,0,0.42)'; ctx.stroke();
      // 정수리 머리카락
      ctx.beginPath(); ctx.ellipse(headX + 0.6, headY, 2.7, 3.3, 0, 0, TAU);
      ctx.fillStyle = gd.hair; ctx.fill();
    } else if (gd.hat === 'cap') {
      // 흰 야구모자: 뒤쪽 머리카락 살짝 + 돔 + 챙
      ctx.beginPath(); ctx.arc(headX - 1.6, headY, HR - 0.2, Math.PI * 0.5, Math.PI * 1.5);
      ctx.lineTo(headX - 1.6, headY); ctx.closePath(); ctx.fillStyle = gd.hair; ctx.fill();
      ctx.beginPath(); ctx.ellipse(headX + 0.6, headY, HR + 0.6, HR + 0.6, 0, 0, TAU);
      const cg = ctx.createRadialGradient(headX - 1.6, headY - 1.8, 1.0, headX + 0.6, headY, HR + 1.2);
      cg.addColorStop(0, '#ffffff'); cg.addColorStop(0.6, gd.hatColor); cg.addColorStop(1, '#bcc6d2');
      ctx.fillStyle = cg; ctx.fill();
      ctx.lineWidth = 1.1; ctx.strokeStyle = 'rgba(0,0,0,0.42)'; ctx.stroke();
      // 챙
      ctx.beginPath(); ctx.ellipse(headX + 8.4, headY, 4.9, 5.9, 0, 0, TAU);
      const bg2 = ctx.createLinearGradient(headX + 3, -6, headX + 13.5, 6);
      bg2.addColorStop(0, '#ffffff'); bg2.addColorStop(1, '#b4bfcd');
      ctx.fillStyle = bg2; ctx.fill();
      ctx.lineWidth = 0.9; ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.stroke();
      // 버튼 + 솔기
      ctx.beginPath(); ctx.arc(headX + 0.6, headY, 1.3, 0, TAU); ctx.fillStyle = '#a7b2bf'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(headX - 5.6, headY); ctx.lineTo(headX + 6.6, headY);
      ctx.moveTo(headX + 0.6, headY - 5.9); ctx.lineTo(headX + 0.6, headY + 5.9);
      ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 0.8; ctx.stroke();
    } else {
      // 모자 없음 (핑크 스윙): 갈색 머리 + 이마/얼굴 크레센트 + 헤어밴드
      ctx.beginPath(); ctx.arc(headX - 1.6, headY, HR + 0.2, 0, TAU);
      ctx.fillStyle = gd.hair; ctx.fill();
      ctx.lineWidth = 1.0; ctx.strokeStyle = 'rgba(0,0,0,0.42)'; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(headX + 3.4, headY, 4.2, 4.8, 0, 0, TAU);
      ctx.fillStyle = gd.skin; ctx.fill();
      // 헤어밴드
      ctx.beginPath(); ctx.arc(headX - 0.4, headY, HR - 1.0, -Math.PI * 0.6, Math.PI * 0.6);
      ctx.strokeStyle = gd.accent; ctx.lineWidth = 2.3; ctx.stroke();
      // 머리 하이라이트
      ctx.beginPath(); ctx.ellipse(headX - 3.2, headY - 3.4, 3.4, 1.5, -0.45, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fill();
    }
    ctx.restore();  // 상체 트위스트 종료

    // 5) 팔 (어깨 → 손)
    const qpt = function (t, ax2, ay2, cx2, cy2, bx2, by2) {
      const u1 = 1 - t;
      return { x: u1 * u1 * ax2 + 2 * u1 * t * cx2 + t * t * bx2, y: u1 * u1 * ay2 + 2 * u1 * t * cy2 + t * t * by2 };
    };
    [-10.2, 10.2].forEach(function (sy) {
      const sx0 = -22.5, sy0 = sy;
      const mx = (sx0 + gx) / 2 + 1.0, my = (sy0 + gy) / 2 + (sy > 0 ? 3.4 : -3.4);
      ctx.beginPath(); ctx.moveTo(sx0, sy0); ctx.quadraticCurveTo(mx, my, gx, gy);
      ctx.lineWidth = 4.6;
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.stroke();
      ctx.lineWidth = 3.7;
      ctx.strokeStyle = (gd.sleeves === 'long') ? gd.arm : gd.skin;
      ctx.stroke();
      if (gd.sleeves === 'short') {
        const q = qpt(0.48, sx0, sy0, mx, my, gx, gy);
        ctx.beginPath(); ctx.moveTo(sx0, sy0);
        ctx.quadraticCurveTo(lerp(sx0, mx, 0.48), lerp(sy0, my, 0.48), q.x, q.y);
        ctx.lineWidth = 4.4; ctx.strokeStyle = gd.top; ctx.stroke();
        ctx.lineWidth = 0.8; ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(sx0, sy0, 2.9, 0, TAU);
      ctx.fillStyle = (gd.sleeves === 'long') ? gd.arm : gd.top; ctx.fill();
      ctx.lineWidth = 0.8; ctx.strokeStyle = 'rgba(0,0,0,0.32)'; ctx.stroke();
    });
    // 장갑 (그립 잡은 손)
    ctx.beginPath(); ctx.arc(gx, gy, 3.4, 0, TAU);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.lineWidth = 0.9; ctx.strokeStyle = 'rgba(0,0,0,0.42)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(gx - 0.8, gy - 0.8, 1.2, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fill();

    // 6) 클럽
    const dxs = hx - gx, dys = hy - gy, dl = hypot(dxs, dys) || 1;
    const ux = dxs / dl, uy = dys / dl;
    if (state.swing.mode === 'thru') {
      const sw = state.swing;
      const k = 1 - clamp(sw.t / sw.dur, 0, 1);
      ctx.beginPath(); ctx.arc(px, 0, R, th, th + 1.15);
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.5 * k).toFixed(3) + ')';
      ctx.lineWidth = 6 * k + 1; ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(hx, hy);
    ctx.lineWidth = 3.6; ctx.strokeStyle = 'rgba(0,0,0,0.34)'; ctx.stroke();
    ctx.lineWidth = 2.2; ctx.strokeStyle = '#eef2f6'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - ux * 3.8, gy - uy * 3.8);
    ctx.lineWidth = 3.3; ctx.strokeStyle = '#23262b'; ctx.stroke();
    ctx.save();
    ctx.translate(hx, hy); ctx.rotate(th);
    const clubId = state.club;
    if (clubId === 'PT') {
      roundRectPath(ctx, -2.1, -5.4, 4.2, 10.8, 1.4);
      ctx.fillStyle = '#dde3e9'; ctx.fill();
      ctx.lineWidth = 0.8; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-0.5, -4.6); ctx.lineTo(-0.5, 4.6);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.0; ctx.stroke();
    } else if (clubId === 'W1') {
      ctx.beginPath(); ctx.ellipse(0.4, 0, 2.6, 4.2, 0, 0, TAU);
      const hg = ctx.createLinearGradient(-2.5, -4, 2.5, 4);
      hg.addColorStop(0, '#616b78'); hg.addColorStop(0.5, '#2c323a'); hg.addColorStop(1, '#14171b');
      ctx.fillStyle = hg; ctx.fill();
      ctx.lineWidth = 0.7; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-0.4, -0.8, 0.9, 1.9, 0.2, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fill();
    } else {
      ctx.beginPath(); ctx.ellipse(0.3, 0, 2.2, 3.2, 0, 0, TAU);
      const hg = ctx.createLinearGradient(-2.5, -3, 2.5, 3);
      hg.addColorStop(0, '#f6f9fb'); hg.addColorStop(0.5, '#c4cdd6'); hg.addColorStop(1, '#77818d');
      ctx.fillStyle = hg; ctx.fill();
      ctx.lineWidth = 0.7; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.stroke();
    }
    ctx.restore();

    ctx.restore();
  }

  // ---------- 골퍼 미니 포트레이트 (선택 카드 · 배지용) ----------
  function drawGolferPortrait(cv, gd) {
    if (!cv) return;
    const c = cv.getContext('2d');
    const S = cv.width;
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath(); c.arc(S / 2, S / 2, S / 2 - 0.5, 0, TAU); c.clip();
    c.scale(S / 100, S / 100);
    const bg = c.createLinearGradient(0, 0, 0, 100);
    bg.addColorStop(0, '#3aa673'); bg.addColorStop(0.6, '#1a7c54'); bg.addColorStop(1, '#0b3d2e');
    c.fillStyle = bg; c.fillRect(0, 0, 100, 100);
    c.beginPath(); c.arc(80, 16, 24, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.12)'; c.fill();

    // 어깨 (상의)
    c.beginPath();
    c.moveTo(16, 100); c.quadraticCurveTo(15, 78, 32, 71); c.lineTo(68, 71);
    c.quadraticCurveTo(85, 78, 84, 100); c.closePath();
    const tg = c.createLinearGradient(0, 68, 0, 100);
    tg.addColorStop(0, gd.topLight); tg.addColorStop(0.55, gd.top); tg.addColorStop(1, gd.topShade);
    c.fillStyle = tg; c.fill();
    c.lineWidth = 1.2; c.strokeStyle = 'rgba(0,0,0,0.25)'; c.stroke();

    // 롱 슬리브(흰 내의 등)
    if (gd.sleeves === 'long') {
      c.beginPath(); c.moveTo(22, 80); c.quadraticCurveTo(12, 90, 9, 100); c.lineTo(22, 100);
      c.quadraticCurveTo(25, 90, 32, 82); c.closePath(); c.fillStyle = gd.arm; c.fill();
      c.beginPath(); c.moveTo(78, 80); c.quadraticCurveTo(88, 90, 91, 100); c.lineTo(78, 100);
      c.quadraticCurveTo(75, 90, 68, 82); c.closePath(); c.fillStyle = gd.arm; c.fill();
      c.lineWidth = 0.8; c.strokeStyle = 'rgba(0,0,0,0.18)'; c.stroke();
    }
    // 칼라
    if (gd.collar) {
      c.beginPath(); c.moveTo(41, 71); c.lineTo(50, 82); c.lineTo(59, 71); c.closePath();
      c.fillStyle = gd.collar; c.fill(); c.lineWidth = 1; c.strokeStyle = 'rgba(0,0,0,0.2)'; c.stroke();
    } else {
      c.beginPath(); c.arc(50, 71, 8, 0.12 * Math.PI, 0.88 * Math.PI);
      c.lineWidth = 2.6; c.strokeStyle = gd.topShade; c.stroke();
    }
    // 목
    c.fillStyle = gd.skinShade; c.fillRect(43.5, 60, 13, 12);
    // 뒤머리 (포니테일 / 똥머리)
    if (gd.hairStyle === 'ponytail') {
      c.beginPath();
      c.moveTo(64, 38); c.quadraticCurveTo(90, 44, 87, 70);
      c.quadraticCurveTo(84, 78, 75, 74); c.quadraticCurveTo(78, 58, 60, 50);
      c.closePath(); c.fillStyle = gd.hair; c.fill();
      c.lineWidth = 0.8; c.strokeStyle = 'rgba(0,0,0,0.25)'; c.stroke();
      c.beginPath(); c.arc(66, 43, 4.2, 0, TAU); c.fillStyle = gd.accent; c.fill();
    } else if (gd.hairStyle === 'bun') {
      c.beginPath(); c.arc(50, 22, 10, 0, TAU); c.fillStyle = gd.hair; c.fill();
      c.lineWidth = 0.8; c.strokeStyle = 'rgba(0,0,0,0.25)'; c.stroke();
    }
    // 머리카락(뒤)
    c.beginPath(); c.ellipse(50, 44, 22, 23, 0, 0, TAU); c.fillStyle = gd.hair; c.fill();
    // 얼굴
    c.beginPath(); c.ellipse(50, 48, 18, 19.5, 0, 0, TAU);
    const fg = c.createRadialGradient(43, 40, 2, 50, 48, 22);
    fg.addColorStop(0, '#ffe6cd'); fg.addColorStop(0.55, gd.skin); fg.addColorStop(1, gd.skinShade);
    c.fillStyle = fg; c.fill();
    // 앞머리
    if (gd.hat === 'cap') {
      c.beginPath(); c.ellipse(50, 32, 19, 7, 0, 0, Math.PI); c.fillStyle = gd.hair; c.fill();
    } else {
      c.beginPath(); c.ellipse(50, 31, 19.5, 9, 0, 0, TAU); c.fillStyle = gd.hair; c.fill();
      c.beginPath(); c.ellipse(50, 34, 16, 12, 0, 0, TAU); c.fillStyle = fg; c.fill();
    }
    // 눈 / 입 / 볼
    c.fillStyle = '#2b2119';
    c.beginPath(); c.arc(42.5, 50, 1.9, 0, TAU); c.fill();
    c.beginPath(); c.arc(57.5, 50, 1.9, 0, TAU); c.fill();
    c.beginPath(); c.arc(50, 56.5, 4.2, 0.15 * Math.PI, 0.85 * Math.PI);
    c.lineWidth = 1.5; c.strokeStyle = '#8c4a3f'; c.lineCap = 'round'; c.stroke();
    c.fillStyle = 'rgba(255,120,120,0.22)';
    c.beginPath(); c.arc(39.5, 55, 3.2, 0, TAU); c.fill();
    c.beginPath(); c.arc(60.5, 55, 3.2, 0, TAU); c.fill();
    // 모자
    if (gd.hat === 'cap') {
      c.beginPath(); c.ellipse(50, 34, 21.5, 17, 0, Math.PI, TAU); c.closePath();
      const cg = c.createLinearGradient(0, 14, 0, 36);
      cg.addColorStop(0, '#ffffff'); cg.addColorStop(1, '#d6dde5');
      c.fillStyle = cg; c.fill();
      c.lineWidth = 1; c.strokeStyle = 'rgba(0,0,0,0.28)'; c.stroke();
      c.beginPath(); c.ellipse(50, 36, 25, 6.5, 0, 0, Math.PI);
      c.fillStyle = '#ffffff'; c.fill(); c.stroke();
      c.beginPath(); c.arc(50, 17.5, 1.6, 0, TAU); c.fillStyle = '#c3ccd6'; c.fill();
    } else if (gd.hat === 'visor') {
      c.beginPath(); c.ellipse(50, 30, 21, 8, 0, 0, TAU);
      c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = 1; c.strokeStyle = 'rgba(0,0,0,0.25)'; c.stroke();
      c.beginPath(); c.ellipse(50, 37, 24, 6, 0, 0, Math.PI);
      c.fillStyle = '#f3f5f8'; c.fill(); c.stroke();
    } else {
      c.beginPath(); c.ellipse(50, 29, 19.5, 8, 0, Math.PI, TAU);
      c.lineWidth = 3.2; c.strokeStyle = gd.accent; c.stroke();
    }
    c.restore();
  }

  function drawMinimap(h, now) {
    const W = view.w, H = view.h;
    const mmW = clamp(W * 0.15, 64, 120), mmH = mmW * 1.28;
    const panel = ui.panelH || 0;
    const x0 = 12, y0 = H - mmH - 12 - panel;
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
    if (!$('golfer-pop').hidden) closeGolferPop();
    const p = canvasPos(e);
    state.drag = { id: e.pointerId, sx: p.x, sy: p.y, cx: p.x, cy: p.y, moved: 0, t0: performance.now(), aim0: state.aimDir, aiming: false };
  }

  function onPointerMove(e) {
    const dr = state.drag;
    if (!dr || e.pointerId !== dr.id) return;
    e.preventDefault();
    const p = canvasPos(e);
    dr.cx = p.x; dr.cy = p.y;
    const dx = p.x - dr.sx, dy = p.y - dr.sy;
    dr.moved = Math.max(dr.moved, hypot(dx, dy));
    // 좌우 드래그 = 조준 회전 (게이지 작동 중에는 조준 고정)
    if (dr.moved > 7 && !state.sweep) {
      dr.aiming = true;
      state.aimDir = normalizeAngle(dr.aim0 + dx * AIM_DRAG_K);
      const k0 = state.previewKey;
      currentPreview();
      if (state.previewKey !== k0) refreshShotUI();
    }
  }

  function onPointerUp(e) {
    const dr = state.drag;
    if (!dr || e.pointerId !== dr.id) return;
    e.preventDefault();
    state.drag = null;
    if (dr.aiming) return;   // 드래그는 조준만
    const dtMs = performance.now() - dr.t0;
    if (dr.moved < 9 && dtMs < 500) {
      // 탭: 스윙 시작 ↔ 임팩트
      if (state.sweep) stopSweep(); else startSweep();
    }
  }

  // 누르고 있으면 반복(조준 버튼)
  function bindHold(el, fn) {
    let t = null, iv = null, viaPointer = false;
    const clear = function () { if (t) { clearTimeout(t); t = null; } if (iv) { clearInterval(iv); iv = null; } };
    el.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      viaPointer = true;
      window.BirdieAudio.unlock();
      fn();
      t = setTimeout(function () { iv = setInterval(fn, 55); }, 260);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { el.addEventListener(ev, clear); });
    el.addEventListener('click', function (e) {
      e.preventDefault();
      if (!viaPointer) fn();   // 키보드 포커스로 활성화한 경우
      viaPointer = false;
    });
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

    // ---- 스윙 게이지 · 조준 · 선수 선택 ----
    $('btn-swing').addEventListener('click', function () {
      if (state.screen !== 'play' || state.phase !== 'aim') return;
      window.BirdieAudio.unlock();
      if (state.sweep) stopSweep(); else startSweep();
    });
    bindHold($('btn-aim-left'), function () { aimBy(-AIM_STEP); });
    bindHold($('btn-aim-right'), function () { aimBy(AIM_STEP); });
    $('btn-pw-less').addEventListener('click', function () { if (state.sweep) return; window.BirdieAudio.ui(); setTargetPower(state.targetPower - 0.03, true); });
    $('btn-pw-more').addEventListener('click', function () { if (state.sweep) return; window.BirdieAudio.ui(); setTargetPower(state.targetPower + 0.03, true); });
    $('btn-golfer').addEventListener('click', function () { openGolferPop(); });

    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!$('golfer-pop').hidden) { closeGolferPop(); return; }
        if (state.sweep) { cancelSweep(); return; }
        closeScorecard();
        return;
      }
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (state.screen !== 'play' || !$('scorecard-modal').hidden || !$('result').hidden) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); if (state.phase === 'aim') aimBy(-AIM_STEP); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); if (state.phase === 'aim') aimBy(AIM_STEP); }
      else if (e.key === ' ' || e.key === 'Spacebar' || e.code === 'Space') {
        if (tag === 'BUTTON') return;   // 버튼 포커스 시엔 버튼 클릭에 맡김
        e.preventDefault();
        if (state.phase !== 'aim') return;
        if (state.sweep) stopSweep(); else startSweep();
      }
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
    measurePanel();
    resizeSwingView();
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
    state.golfer = 'pink';
    try {
      state.muted = localStorage.getItem(STORE.mute) === '1';
      state.hintDone = localStorage.getItem(STORE.hint) === '1';
      const g = localStorage.getItem(STORE.golfer);
      if (g && GOLFERS[g]) state.golfer = g;
    } catch (e) {}
    window.BirdieAudio.setMuted(state.muted);
    const mb = $('btn-mute');
    mb.textContent = state.muted ? '🔇' : '🔊';
    mb.setAttribute('aria-pressed', state.muted ? 'true' : 'false');
    mb.setAttribute('aria-label', state.muted ? '소리 켜기' : '소리 끄기');

    buildClubBar();
    buildHoleGrid();
    buildGolferUI();
    updateGolferUI();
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
        views: { w: view.w, h: view.h },
        // ---- 조준 · 스윙 게이지 · 골퍼 ----
        aimDirDeg: Math.round(state.aimDir * 1800 / Math.PI) / 10,
        targetPower: state.targetPower, targetPowerPct: Math.round(state.targetPower * 100),
        targetManual: state.targetManual,
        sweeping: !!state.sweep,
        needle: state.sweep ? state.sweep.power : null,
        needlePct: state.sweep ? Math.round(state.sweep.power * 1000) / 10 : null,
        sweet: SWEET[state.club], good: GOOD[state.club],
        sweetRange: [Math.max(0, state.targetPower - SWEET[state.club]), Math.min(1, state.targetPower + SWEET[state.club])],
        panelVisible: !$('swing-panel').classList.contains('hide'),
        panelH: ui.panelH,
        btnSwingLabel: $('btn-swing-label').textContent,
        gaugeSweetCss: { left: $('gauge-sweet').style.left, width: $('gauge-sweet').style.width },
        gaugeGoodCss: { left: $('gauge-good').style.left, width: $('gauge-good').style.width },
        spPowerText: $('sp-power').textContent, spDistText: $('sp-dist').textContent,
        judgeVisible: $('judge').classList.contains('show'),
        judgeKind: $('judge').dataset.kind || '',
        judgeText: $('judge').innerText ? $('judge').innerText.replace(/\n/g, ' ') : '',
        lastJudge: state.lastJudge ? {
          verdict: state.lastJudge.verdict, label: state.lastJudge.label, sub: state.lastJudge.sub,
          err: state.lastJudge.err, needle: state.lastJudge.needle, target: state.lastJudge.target,
          mult: state.lastJudge.mult, curveDeg: state.lastJudge.curveDeg, power: state.lastJudge.power, club: state.lastJudge.club
        } : null,
        previewDist: state.preview ? Math.round(state.preview.total) : null,
        previewWater: state.preview ? !!state.preview.water : false,
        previewHoled: state.preview ? !!state.preview.holed : false,
        swingMode: state.swing.mode,
        swingAngleDeg: Math.round(state.swing.angle * 1800 / Math.PI) / 10,
        golfer: state.golfer, golferName: (GOLFERS[state.golfer] || GOLFERS.pink).name,
        golferChoices: GOLFER_ORDER.map(function (id) { return { id: id, name: GOLFERS[id].name, role: GOLFERS[id].role }; }),
        selectedGolfers: Array.from(document.querySelectorAll('.golfer-card.selected')).map(function (b) { return b.dataset.golfer; }),
        selectedPopGolfers: Array.from(document.querySelectorAll('.gp-item.selected')).map(function (b) { return b.dataset.golfer; }),
        golferPopOpen: !$('golfer-pop').hidden,
        golferChipName: $('golfer-chip-name').textContent,
        sv: { w: svW, h: svH, figurePx: Math.round(svH * 0.72), visible: !$('swingview').classList.contains('hide') },
        svName: $('sv-name').textContent, svClub: $('sv-club').textContent,
        golferScreen: (function () {
          if (!h) return null;
          const pos = (state.phase === 'flight' && state.shot) ? state.lastShotPos : state.ball;
          const s = W2S(pos.x, pos.y);
          const gm = golferMetrics();
          const tx = gm.torsoX * gm.u;
          return { x: Math.round(s.x + Math.cos(state.aimDir) * tx), y: Math.round(s.y + Math.sin(state.aimDir) * tx), u: gm.u };
        })(),
        ballScreen: (function () { const s = W2S(state.ball.x, state.ball.y); return { x: Math.round(s.x), y: Math.round(s.y) }; })()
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
      shoot: function (dir, power) { if (dir != null) state.aimDir = dir; return fireShot(state.aimDir, power, 0, null); },
      startSweep: startSweep,
      stopSweep: stopSweep,
      aimBy: aimBy,
      setTargetPower: function (p) { setTargetPower(Number(p), true); return state.targetPower; },
      autoTargetPower: function () { setTargetPower(computeAutoPower(), false); return state.targetPower; },
      setGolfer: setGolfer,
      openGolferPop: openGolferPop,
      closeGolferPop: closeGolferPop,
      setSpeed: function (k) { state.speed = clamp(Number(k) || 1, 0.25, 60); return state.speed; },
      predict: function (dir, power, clubId) {
        const r = simulateShot(state.hole, state.ball, state.lie, clubId || state.club, dir, power, 0);
        return { holed: r.holed, water: r.water, total: r.total, carry: r.carry, final: r.final, surface: r.surface, lip: r.lip, trees: r.trees };
      },
      bannerAction: function (i) { const b = document.querySelectorAll('#banner-actions .btn'); if (b[i]) b[i].click(); }
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
