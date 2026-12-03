// Ember Apex GP — everything on screen: the sunset circuit pre-rendered once
// to an offscreen canvas (grass, asphalt, curbs, grandstands, corner names),
// then each frame the cars, skid marks, particles, speed lines and the HUD.
// The HUD stays off the road: lap and time top-left, position top-centre,
// speed top-right, minimap bottom-right.
import { COLORS, CORNERS, PHYSICS, RACE, VIEW } from './config.js';
import { SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_PAUSED, SCREEN_RACE, SCREEN_TITLE } from './world.js';

const FONT = 'Arial, Helvetica, sans-serif';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas, track, random) {
  const ctx = canvas.getContext('2d');
  const W = VIEW.width;
  const H = VIEW.height;
  canvas.width = W;
  canvas.height = H;

  // ---- static layer: the whole circuit painted once -----------------------
  const layer = document.createElement('canvas');
  layer.width = track.world.width;
  layer.height = track.world.height;
  paintStatic(layer.getContext('2d'));

  function paintStatic(g) {
    const { width: w, height: h } = track.world;
    // Dusk grass.
    g.fillStyle = COLORS.grass;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i += 1) {
      const x = random.next() * w;
      const y = random.next() * h;
      g.fillStyle = random.next() < 0.5 ? COLORS.grassLight : COLORS.grassDark;
      g.globalAlpha = 0.25 + random.next() * 0.35;
      g.beginPath();
      g.arc(x, y, 2 + random.next() * 7, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;

    const pts = track.samples;
    const pathThrough = (list) => {
      g.beginPath();
      g.moveTo(list[0].x, list[0].y);
      for (let i = 1; i < list.length; i += 1) g.lineTo(list[i].x, list[i].y);
      g.closePath();
    };

    // Curbs: red and white dashes along both edges, under the asphalt.
    for (const side of [-1, 1]) {
      const edge = pts.map((p) => ({ x: p.x + -p.ty * side * (track.half + 2), y: p.y + p.tx * side * (track.half + 2) }));
      for (const [color, offset] of [[COLORS.curbRed, 0], [COLORS.curbWhite, 26]]) {
        pathThrough(edge);
        g.strokeStyle = color;
        g.lineWidth = 10;
        g.setLineDash([26, 26]);
        g.lineDashOffset = offset;
        g.stroke();
      }
    }
    g.setLineDash([]);

    // Asphalt ribbon.
    pathThrough(pts);
    g.strokeStyle = COLORS.asphalt;
    g.lineWidth = track.half * 2;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.stroke();
    // Edge lines.
    pathThrough(pts);
    g.strokeStyle = COLORS.asphaltEdge;
    g.lineWidth = track.half * 2 - 6;
    g.stroke();
    // Centre dashes.
    pathThrough(pts);
    g.strokeStyle = COLORS.centreDash;
    g.lineWidth = 3;
    g.setLineDash([26, 34]);
    g.globalAlpha = 0.5;
    g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 1;

    // Start / finish: a checkered band across the track at s = 0.
    const start = track.at(0);
    const cols = 8;
    const rows = 2;
    const cell = (track.half * 2) / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const along = -track.half + c * cell;
        const across = (r - 1) * 7;
        const x = start.x + start.tx * across + -start.ty * along;
        const y = start.y + start.ty * across + start.tx * along;
        g.fillStyle = (r + c) % 2 === 0 ? '#f5f5f5' : '#151515';
        g.save();
        g.translate(x, y);
        g.rotate(Math.atan2(start.ty, start.tx));
        g.fillRect(0, 0, cell + 1, 7);
        g.restore();
      }
    }

    // Grandstands along the main straight, on the infield side so they never
    // cover the start line or the straight's name.
    const stand = track.at(track.length * 0.06);
    g.save();
    g.translate(stand.x, stand.y);
    g.rotate(Math.atan2(stand.ty, stand.tx));
    g.fillStyle = '#2a2438';
    roundRect(g, -260, -194, 520, 64, 8);
    g.fill();
    g.fillStyle = '#ff7a1a';
    for (let i = 0; i < 12; i += 1) g.fillRect(-244 + i * 42, -182, 26, 40);
    g.restore();

    // Trees: deterministic dots of green, kept clear of the asphalt.
    for (let i = 0; i < 90; i += 1) {
      const x = 60 + random.next() * (w - 120);
      const y = 60 + random.next() * (h - 120);
      if (track.nearest(x, y).dist < track.half + 70) continue;
      g.fillStyle = '#1c3d24';
      g.beginPath();
      g.arc(x, y, 16 + random.next() * 10, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#2c5a35';
      g.beginPath();
      g.arc(x - 4, y - 4, 11 + random.next() * 7, 0, Math.PI * 2);
      g.fill();
    }

    // Corner names on the grass.
    g.fillStyle = 'rgba(255, 243, 224, 0.55)';
    g.font = `bold 30px ${FONT}`;
    g.textAlign = 'center';
    for (const c of CORNERS) {
      const p = track.at(track.length * c.s);
      const nx = -p.ty;
      const ny = p.tx;
      g.fillText(c.label, p.x + nx * (track.half + 130), p.y + ny * (track.half + 130));
    }
  }

  // ---- cars ---------------------------------------------------------------
  function drawCar(car) {
    const def = car.def;
    const L = PHYSICS.carLength;
    const Wd = PHYSICS.carWidth;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Shadow.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    roundRect(ctx, -L / 2 + 3, -Wd / 2 + 3, L, Wd, 7);
    ctx.fill();
    // Wheels.
    ctx.fillStyle = '#101014';
    for (const [wx, wy] of [[-L / 2 + 5, -Wd / 2 - 1], [-L / 2 + 5, Wd / 2 - 5], [L / 2 - 9, -Wd / 2 - 1], [L / 2 - 9, Wd / 2 - 5]]) {
      ctx.fillRect(wx, wy, 9, 6);
    }
    // Body: nose tapers, tail is square; rivals without a wing read different.
    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.moveTo(L / 2, 0);
    ctx.lineTo(L / 2 - 6, -Wd / 2);
    ctx.lineTo(-L / 2, -Wd / 2);
    ctx.lineTo(-L / 2, Wd / 2);
    ctx.lineTo(L / 2 - 6, Wd / 2);
    ctx.closePath();
    ctx.fill();
    // Rear wing.
    if (def.wing) {
      ctx.fillStyle = def.dark;
      ctx.fillRect(-L / 2 - 2, -Wd / 2 - 2, 5, Wd + 4);
    }
    // Stripe down the spine.
    if (def.stripe) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fillRect(-L / 2 + 2, -2, L - 10, 4);
    }
    // Windshield and roof, with the number on top.
    ctx.fillStyle = '#101826';
    roundRect(ctx, 2, -Wd / 2 + 3, 9, Wd - 6, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    roundRect(ctx, -8, -Wd / 2 + 4, 8, Wd - 8, 2);
    ctx.fill();
    ctx.fillStyle = '#101014';
    ctx.font = `bold 9px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.number, -4, 0);
    // Headlights.
    ctx.fillStyle = '#fff8c0';
    ctx.fillRect(L / 2 - 2, -Wd / 2 + 2, 2, 3);
    ctx.fillRect(L / 2 - 2, Wd / 2 - 5, 2, 3);
    ctx.restore();
    // Player marker: a small chevron above the player's car.
    if (def.player) {
      ctx.save();
      ctx.translate(car.x, car.y - 30);
      ctx.fillStyle = COLORS.ember;
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.lineTo(-7, -4);
      ctx.lineTo(7, -4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // ---- HUD ----------------------------------------------------------------
  function panel(x, y, w, h) {
    ctx.fillStyle = COLORS.panel;
    ctx.strokeStyle = COLORS.panelEdge;
    ctx.lineWidth = 1;
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();
  }

  function drawMinimap(state) {
    const mw = 210;
    const mh = 132;
    const x0 = W - mw - 16;
    const y0 = H - mh - 16;
    panel(x0, y0, mw, mh);
    const sx = mw / track.world.width;
    const sy = mh / track.world.height;
    const s = Math.min(sx, sy) * 0.92;
    const ox = x0 + (mw - track.world.width * s) / 2;
    const oy = y0 + (mh - track.world.height * s) / 2;
    ctx.beginPath();
    ctx.strokeStyle = '#8a8f9c';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    for (let i = 0; i < track.samples.length; i += 2) {
      const p = track.samples[i];
      if (i === 0) ctx.moveTo(ox + p.x * s, oy + p.y * s);
      else ctx.lineTo(ox + p.x * s, oy + p.y * s);
    }
    ctx.closePath();
    ctx.stroke();
    for (const car of state.cars) {
      ctx.fillStyle = car.def.color;
      ctx.beginPath();
      ctx.arc(ox + car.x * s, oy + car.y * s, car.def.player ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#101014';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function drawHud(state, world, best) {
    const p = state.player;
    const pos = world.playerPosition();
    const suffix = pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th';
    const kmh = Math.round(Math.abs(p.speed) * 0.36);
    ctx.textBaseline = 'alphabetic';

    // Lap + times, top-left. Best lap is the better of the run's best so far
    // and the all-time best — never blank once a lap is in.
    const runBest = p.lapTimes.length ? Math.min(...p.lapTimes) : 0;
    const bestLap = runBest && best ? Math.min(runBest, best) : (runBest || best);
    panel(16, 16, 250, 108);
    ctx.fillStyle = COLORS.cream;
    ctx.textAlign = 'left';
    ctx.font = `bold 34px ${FONT}`;
    ctx.fillText(`LAP ${Math.min(RACE.laps, p.lap)}/${RACE.laps}`, 32, 56);
    ctx.font = `20px ${FONT}`;
    ctx.fillStyle = 'rgba(255, 243, 224, 0.85)';
    ctx.fillText(`TIME ${world.formatTime(state.raceTime)}`, 32, 86);
    ctx.fillText(`BEST ${world.formatTime(bestLap)}`, 32, 110);

    // Position, top-centre.
    panel(W / 2 - 70, 16, 140, 76);
    ctx.textAlign = 'center';
    ctx.fillStyle = pos === 1 ? '#ffd23e' : COLORS.cream;
    ctx.font = `bold 44px ${FONT}`;
    ctx.fillText(`${pos}${suffix}`, W / 2, 66);
    ctx.font = `15px ${FONT}`;
    ctx.fillStyle = 'rgba(255, 243, 224, 0.8)';
    ctx.fillText(`of ${RACE.cars}`, W / 2, 84);

    // Speed, top-right.
    panel(W - 216, 16, 200, 108);
    ctx.textAlign = 'right';
    ctx.fillStyle = COLORS.cream;
    ctx.font = `bold 56px ${FONT}`;
    ctx.fillText(String(kmh), W - 66, 76);
    ctx.font = `18px ${FONT}`;
    ctx.fillStyle = 'rgba(255, 243, 224, 0.85)';
    ctx.fillText('km/h', W - 66, 104);
    ctx.textAlign = 'left';
    // Speed bar.
    ctx.fillStyle = 'rgba(255, 243, 224, 0.25)';
    roundRect(ctx, W - 200, 112, 168, 6, 3);
    ctx.fill();
    ctx.fillStyle = kmh > 200 ? '#ff5a3c' : COLORS.ember;
    roundRect(ctx, W - 200, 112, 168 * Math.min(1, kmh / 230), 6, 3);
    ctx.fill();

    drawMinimap(state);

    // Wrong way, centre.
    if (state.wrongWayTime > 0.5) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff5a3c';
      ctx.font = `bold 34px ${FONT}`;
      ctx.fillText('WRONG WAY!', W / 2, 150);
    }
    // The player finished: banner while the field catches up.
    if (state.finishAt) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd23e';
      ctx.font = `bold 40px ${FONT}`;
      ctx.fillText('FINISH!', W / 2, 150);
    }
    // Off-track hint.
    if (p.offTrack && Math.abs(p.speed) > 60) {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255, 243, 224, 0.9)';
      ctx.font = `bold 20px ${FONT}`;
      ctx.fillText('OFF TRACK — GRASS SLOWS YOU DOWN', W / 2, H - 24);
    }
  }

  function drawTitle(state, best) {
    ctx.fillStyle = 'rgba(12, 8, 24, 0.45)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff7a1a';
    ctx.font = `bold 84px ${FONT}`;
    ctx.fillText('EMBER APEX GP', W / 2, 150);
    ctx.fillStyle = COLORS.cream;
    ctx.font = `26px ${FONT}`;
    ctx.fillText('A sunset sprint around the Ember Ring — 3 laps, 4 cars, one winner.', W / 2, 192);
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillStyle = '#ffd23e';
    ctx.fillText('PRESS SPACE OR CLICK TO START', W / 2, 258);
    ctx.font = `20px ${FONT}`;
    ctx.fillStyle = 'rgba(255, 243, 224, 0.9)';
    ctx.fillText('Drive:  ↑ / W throttle · ↓ / S brake · ← → / A D steer · P pause · R restart · M mute', W / 2, 300);
    if (best > 0) {
      ctx.fillStyle = '#17c3b2';
      ctx.font = `bold 22px ${FONT}`;
      ctx.fillText(`BEST LAP ${best.toFixed(3)}s`, W / 2, 336);
    }
    // The grid, named, so the cover shows the field.
    ctx.font = `bold 18px ${FONT}`;
    ctx.fillStyle = COLORS.cream;
    ctx.fillText('EMBER 07  ·  AQUA 12  ·  ROSE 23  ·  GOLD 42', W / 2, H - 28);
  }

  function drawCountdown(state) {
    const n = Math.ceil(state.countdown);
    const frac = state.countdown - Math.floor(state.countdown);
    ctx.textAlign = 'center';
    // Lights.
    for (let i = 0; i < 3; i += 1) {
      const lit = state.countdown <= 3 - i;
      ctx.fillStyle = lit ? '#ff3b30' : 'rgba(255, 243, 224, 0.25)';
      ctx.beginPath();
      ctx.arc(W / 2 - 70 + i * 70, 150, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 243, 224, 0.5)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.fillStyle = COLORS.cream;
    ctx.font = `bold 120px ${FONT}`;
    ctx.globalAlpha = 0.35 + 0.65 * frac;
    ctx.fillText(n > 0 ? String(n) : 'GO!', W / 2, 330);
    ctx.globalAlpha = 1;
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(12, 8, 24, 0.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.cream;
    ctx.font = `bold 64px ${FONT}`;
    ctx.fillText('PAUSED', W / 2, H / 2 - 10);
    ctx.font = `24px ${FONT}`;
    ctx.fillText('P or click to resume · R to restart', W / 2, H / 2 + 36);
  }

  function drawFinished(state, world) {
    ctx.fillStyle = 'rgba(12, 8, 24, 0.5)';
    ctx.fillRect(0, 0, W, H);
    const results = state.results || [];
    const pw = 680;
    const ph = 96 + results.length * 52;
    const x0 = (W - pw) / 2;
    const y0 = (H - ph) / 2 - 20;
    panel(x0, y0, pw, ph);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23e';
    ctx.font = `bold 44px ${FONT}`;
    ctx.fillText('FINISH!', W / 2, y0 + 58);
    const me = results.find((r) => r.player);
    ctx.fillStyle = COLORS.cream;
    ctx.font = `24px ${FONT}`;
    ctx.fillText(me ? `You finished ${me.position}${me.position === 1 ? 'st' : me.position === 2 ? 'nd' : me.position === 3 ? 'rd' : 'th'} — ${world.formatTime(me.time)}` : '', W / 2, y0 + 92);
    ctx.textAlign = 'left';
    ctx.font = `20px ${FONT}`;
    results.forEach((r, i) => {
      const y = y0 + 128 + i * 52;
      ctx.fillStyle = r.player ? '#ff7a1a' : COLORS.cream;
      ctx.fillText(`${r.position}.  ${r.name} ${r.number}`, x0 + 28, y);
      ctx.textAlign = 'right';
      ctx.fillText(r.time ? world.formatTime(r.time) : `+${r.gap.toFixed(2)}s`, x0 + pw - 210, y);
      ctx.fillText(`BEST ${world.formatTime(r.bestLap)}`, x0 + pw - 28, y);
      ctx.textAlign = 'left';
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 243, 224, 0.9)';
    ctx.font = `20px ${FONT}`;
    ctx.fillText('Press R to race again', W / 2, y0 + ph + 34);
  }

  function drawSpeedLines(state) {
    const p = state.player;
    const spd = Math.abs(p.speed);
    if (spd < 430 || state.screen !== SCREEN_RACE) return;
    const strength = Math.min(1, (spd - 430) / 190);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 243, 224, ${0.35 * strength})`;
    ctx.lineWidth = 2;
    const cx = W / 2;
    const cy = H / 2;
    for (let i = 0; i < 14; i += 1) {
      const a = (i / 14) * Math.PI * 2 + state.raceTime * 0.4;
      const r1 = 300 + ((i * 53) % 120);
      const r2 = r1 + 40 + spd * 0.08;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Paint one frame: world (camera) then HUD/screens on top. */
  function draw(state, screen, best, world) {
    ctx.fillStyle = COLORS.sky;
    ctx.fillRect(0, 0, W, H);
    const cam = state.camera;
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    // Only the visible slice of the static layer.
    const vw = W / cam.zoom;
    const vh = H / cam.zoom;
    const sx = Math.max(0, cam.x - vw / 2);
    const sy = Math.max(0, cam.y - vh / 2);
    ctx.drawImage(layer, sx, sy, vw, vh, sx, sy, vw, vh);
    // Skid marks.
    for (const s of state.skids) {
      ctx.strokeStyle = `rgba(12, 12, 16, ${0.5 * s.life})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    // Particles.
    for (const p of state.particles) {
      if (p.kind === 'dust') {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife) * 0.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    // Cars, slowest first so the leader paints on top.
    const order = [...state.cars].sort((a, b) => a.progress - b.progress);
    for (const car of order) drawCar(car);
    ctx.restore();

    drawSpeedLines(state);
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_COUNTDOWN) drawCountdown(state);
    else if (screen === SCREEN_RACE || screen === SCREEN_PAUSED) {
      drawHud(state, world, best);
      if (screen === SCREEN_PAUSED) drawPaused();
    } else if (screen === SCREEN_FINISHED) drawFinished(state, world);
  }

  return { draw };
}
