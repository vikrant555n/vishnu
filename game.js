(() => {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  // UI refs
  const hud = document.getElementById("hud");
  const pressureWrap = document.getElementById("pressure-wrap");
  const pressureFill = document.getElementById("pressure-fill");
  const scoreEl = document.getElementById("score-val");
  const bestEl = document.getElementById("best-val");
  const comboPill = document.getElementById("combo-pill");
  const comboEl = document.getElementById("combo-val");
  const waveEl = document.getElementById("wave-val");
  const timerPill = document.getElementById("timer-pill");
  const timerEl = document.getElementById("timer-val");
  const objPipesEl = document.getElementById("obj-pipes");
  const objHearthsEl = document.getElementById("obj-hearths");
  const objChutesEl = document.getElementById("obj-chutes");
  const tempFill = document.getElementById("temp-fill");
  const tempEl = document.getElementById("temp-val");
  const livesBar = document.getElementById("lives-bar");
  const muteBtn = document.getElementById("mute-btn");

  const startOverlay = document.getElementById("start-overlay");
  const levelCompleteOverlay = document.getElementById("level-complete-overlay");
  const gameoverOverlay = document.getElementById("gameover-overlay");
  const startBtn = document.getElementById("start-btn");
  const lcReplayBtn = document.getElementById("lc-replay-btn");
  const restartBtn = document.getElementById("restart-btn");
  const lcScoreEl = document.getElementById("lc-score");
  const lcGeodesEl = document.getElementById("lc-geodes");
  const lcTempEl = document.getElementById("lc-temp");
  const lcPipesEl = document.getElementById("lc-pipes");
  const lcHearthsEl = document.getElementById("lc-hearths");
  const lcChutesEl = document.getElementById("lc-chutes");
  const lcTimeEl = document.getElementById("lc-time");
  const finalScoreEl = document.getElementById("final-score");
  const finalGeodesEl = document.getElementById("final-geodes");
  const finalBestEl = document.getElementById("final-best");

  // Palette for colourful geodes & cave crystals
  const CRYSTAL_TYPES = [
    { name: "Amethyst", inner: "#d37dff", glow: "#a855f7", core: "#f5d0fe", points: 100, hp: 100 },
    { name: "Aquamarine", inner: "#3df5d6", glow: "#00d4ff", core: "#d8fff8", points: 120, hp: 110 },
    { name: "Citrine", inner: "#ffd166", glow: "#ff9f1c", core: "#fff7cc", points: 140, hp: 120 },
    { name: "Rose Quartz", inner: "#ff72b6", glow: "#ff4d94", core: "#ffe4f1", points: 150, hp: 125 },
    { name: "Prismatic", inner: "#80ffea", glow: "#ff6ec7", core: "#ffffff", points: 250, hp: 150, prismatic: true },
  ];

  // Web Audio Synthesizer (no external assets)
  let audioCtx = null;
  let muted = false;

  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function playPuffSound(power = 0.5) {
    if (muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const dur = 0.14 + power * 0.12;
    const bufferSize = Math.floor(audioCtx.sampleRate * dur);
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.8);
    }
    const noise = audioCtx.createBufferSource();
    noise.buffer = buffer;

    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(320 + power * 280, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + dur);
    filter.Q.value = 1.6;

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18 + power * 0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    noise.start(now);
  }

  function playCrackSound(combo = 1) {
    if (muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
    const base = pentatonic[Math.min(combo - 1, pentatonic.length - 1)];
    [base, base * 1.25, base * 1.5].forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = i === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.03);
      gain.gain.setValueAtTime(0.001, now + i * 0.03);
      gain.gain.linearRampToValueAtTime(0.09 / (i + 1), now + i * 0.03 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.03 + 0.42);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + i * 0.03);
      osc.stop(now + i * 0.03 + 0.45);
    });
  }

  function playHitSound() {
    if (muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.25);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  // Sizing & Cave Backdrop Generation
  let W = 1280;
  let H = 720;
  let dpr = 1;

  let caveCrystals = [];
  let stalactites = [];
  let dustMotes = [];

  function buildCaveBackdrop() {
    caveCrystals = [];
    stalactites = [];
    dustMotes = [];

    const crystalColors = [
      ["#9b5de5", "#d9a7ff"],
      ["#00bbf9", "#8ef2ff"],
      ["#00f5d4", "#a8ffef"],
      ["#f15bb5", "#ffaad9"],
      ["#fee440", "#fff4a3"],
    ];

    // Left & right glowing crystal clusters
    const clusters = [
      { x: 0.06, y: 0.92, count: 6, side: 1, scale: 1.15 },
      { x: 0.19, y: 0.98, count: 4, side: 1, scale: 0.85 },
      { x: 0.94, y: 0.91, count: 6, side: -1, scale: 1.2 },
      { x: 0.81, y: 0.98, count: 4, side: -1, scale: 0.85 },
      { x: 0.05, y: 0.56, count: 4, side: 1, scale: 0.72 },
      { x: 0.95, y: 0.52, count: 4, side: -1, scale: 0.75 },
      { x: 0.34, y: 0.08, count: 4, side: 0, scale: 0.6, ceiling: true },
      { x: 0.68, y: 0.06, count: 4, side: 0, scale: 0.62, ceiling: true },
    ];

    clusters.forEach((c, ci) => {
      const palette = crystalColors[ci % crystalColors.length];
      for (let i = 0; i < c.count; i++) {
        const angleBase = c.ceiling ? Math.PI / 2 : -Math.PI / 2;
        const spread = (i - (c.count - 1) / 2) * 0.28 + (Math.random() - 0.5) * 0.08;
        const len = (75 + Math.random() * 85) * c.scale;
        const width = (18 + Math.random() * 18) * c.scale;
        caveCrystals.push({
          x: c.x * W + (Math.random() - 0.5) * 38,
          y: c.y * H + (Math.random() - 0.5) * 18,
          angle: angleBase + spread + c.side * 0.18,
          len,
          width,
          color: palette[0],
          highlight: palette[1],
          phase: Math.random() * Math.PI * 2,
        });
      }
    });

    // Ceiling stalactites
    const count = Math.max(12, Math.floor(W / 95));
    for (let i = 0; i < count; i++) {
      const x = (i + 0.5) * (W / count) + (Math.random() - 0.5) * 28;
      stalactites.push({
        x,
        w: 36 + Math.random() * 48,
        h: 46 + Math.random() * 92,
      });
    }

    // Floating bioluminescent dust motes
    for (let i = 0; i < 42; i++) {
      const pal = crystalColors[i % crystalColors.length];
      dustMotes.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 1.5 + Math.random() * 2.8,
        vy: -8 - Math.random() * 16,
        vx: (Math.random() - 0.5) * 10,
        color: pal[1],
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bellows.x = W / 2;
    bellows.y = H - 96;
    if (typeof player !== "undefined") {
      player.x = Math.max(48, Math.min(W - 48, player.x || W / 2));
      player.y = Math.max(H - 170, Math.min(H - 68, player.y || H - 78));
    }
    buildCaveBackdrop();
    if (typeof layoutBladders === "function") layoutBladders();
    if (typeof layoutQuartzBellows === "function") layoutQuartzBellows();
    if (typeof layoutHearths === "function") layoutHearths();
    if (typeof layoutOutputChutes === "function") layoutOutputChutes();
    if (typeof layoutPipeBlocks === "function") layoutPipeBlocks();
  }

  // Game State
  let mode = "start"; // start | playing | gameover
  let score = 0;
  let bestScore = parseInt(localStorage.getItem("geodeBellowsBest") || "0", 10);
  let geodesCracked = 0;
  let lives = 3;
  let wave = 1;
  let combo = 0;
  let comboTimer = 0;
  const LEVEL_DURATION = 90; // seconds countdown challenge
  let timeLeft = LEVEL_DURATION;
  let forgeTemp = 120; // 120°C ambient -> 1000°C blazing
  let systemPressure = 18; // 0 -> 100 PSI monitored by brass gauges
  let time = 0;
  let shake = 0;
  let spawnTimer = 0;
  let hazardTimer = 0;

  const player = {
    x: 640,
    y: 620,
    vx: 0,
    vy: 0,
    facing: 1,
    walkPhase: 0,
    speed: 320,
    r: 26,
  };

  const keys = new Set();

  const bellows = {
    x: 640,
    y: 602,
    angle: -Math.PI / 2,
    squeeze: 0, // 0 relaxed -> 1 compressed
    charging: false,
    charge: 0, // 0 -> 1
    cooldown: 0,
  };

  let bladders = [];
  let activeBladder = null;

  function layoutBladders() {
    const specs = [
      { px: 0.16, rx: 32, ry: 20, strength: 1.0, chargeRate: 2.0, refillTime: 0.75, label: "1.0x", palette: { body: "#0077b6", glow: "#48cae4", gust: "#90e0ef" } },
      { px: 0.39, rx: 38, ry: 24, strength: 1.35, chargeRate: 1.45, refillTime: 1.05, label: "1.3x", palette: { body: "#7b2cbf", glow: "#c77dff", gust: "#e0aaff" } },
      { px: 0.61, rx: 43, ry: 27, strength: 1.8, chargeRate: 1.05, refillTime: 1.4, label: "1.8x", palette: { body: "#cc6600", glow: "#ffd166", gust: "#fff2b2" } },
      { px: 0.84, rx: 46, ry: 29, strength: 2.1, chargeRate: 0.9, refillTime: 1.7, label: "2.1x", palette: { body: "#b5179e", glow: "#ff6ec7", gust: "#ffc2e2" } },
    ];
    if (bladders.length === 0) {
      bladders = specs.map((s) => ({
        x: W * s.px,
        y: H - 56,
        rx: s.rx,
        ry: s.ry,
        px: s.px,
        strength: s.strength,
        chargeRate: s.chargeRate,
        refillTime: s.refillTime,
        label: s.label,
        compress: 0, // 0 relaxed -> 1 fully compressed
        targetCompress: 0,
        charging: false,
        refill: 0, // cooldown before next use
        bounce: 0,
        palette: s.palette,
      }));
    } else {
      bladders.forEach((b) => {
        b.x = W * b.px;
        b.y = H - 56;
      });
    }
  }

  function releaseBladder(b) {
    if (!b || !b.charging) return;
    const rawPower = Math.max(0.35, b.compress);
    const power = rawPower * b.strength;
    b.charging = false;
    b.targetCompress = 0;
    b.bounce = 0.55;
    b.refill = b.refillTime;
    activeBladder = null;

    shake = Math.max(shake, 4 + power * 5.5);
    playPuffSound(Math.min(1, rawPower + 0.25));
    addForgeHeat(35 + power * 45);

    // Send a compressed-air pulse through the crystal pipes to connected machines
    if (bladders.length >= 4 && quartzBellows.length >= 2) {
      const idx = bladders.indexOf(b);
      if (idx === 0) {
        pipePulses.push({ x1: b.x, y1: b.y - 10, x2: quartzBellows[0].x, y2: quartzBellows[0].y, t: 0, speed: 1.5, color: "#48cae4", targetQuartz: 0 });
        pipePulses.push({ x1: b.x, y1: b.y + 4, x2: bladders[1].x, y2: bladders[1].y + 4, t: 0, speed: 1.9, color: "#c77dff" });
      } else if (idx === bladders.length - 1) {
        pipePulses.push({ x1: b.x, y1: b.y - 10, x2: quartzBellows[2].x, y2: quartzBellows[2].y, t: 0, speed: 1.5, color: "#ff6ec7", targetQuartz: 2 });
        pipePulses.push({ x1: b.x, y1: b.y + 4, x2: bladders[bladders.length - 2].x, y2: bladders[bladders.length - 2].y + 4, t: 0, speed: 1.9, color: "#ffd166" });
      } else {
        pipePulses.push({ x1: b.x, y1: b.y + 4, x2: bladders[idx - 1].x, y2: bladders[idx - 1].y + 4, t: 0, speed: 1.8, color: b.palette.glow });
        pipePulses.push({ x1: b.x, y1: b.y + 4, x2: bladders[idx + 1].x, y2: bladders[idx + 1].y + 4, t: 0, speed: 1.8, color: b.palette.glow });
      }
    }

    // Launch a wide vertical mega-gust scaled by the bladder's compression strength
    const speed = 520 + power * 310;
    gusts.push({
      x: b.x,
      y: b.y - 26,
      vx: (Math.random() - 0.5) * 45,
      vy: -speed,
      r: 36 + power * 28,
      power: Math.min(1.6, power),
      life: 0.9 + Math.min(0.45, power * 0.2),
      maxLife: 0.9 + Math.min(0.45, power * 0.2),
      hitIds: new Set(),
    });

    // Spark & air burst particles
    for (let i = 0; i < Math.floor(14 + power * 14); i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 0.85;
      const spd = 220 + Math.random() * 340;
      particles.push({
        x: b.x + (Math.random() - 0.5) * 28,
        y: b.y - 20,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 2.5 + Math.random() * 4,
        color: i % 2 === 0 ? b.palette.gust : "#ffd166",
        life: 0.4 + Math.random() * 0.35,
        maxLife: 0.75,
        gravity: -40,
      });
    }
  }

  function findNearestBladder(x, y, maxDist = 92) {
    let best = null;
    let bestD = maxDist;
    for (const b of bladders) {
      if (b.refill > 0) continue;
      const d = Math.hypot(x - b.x, y - b.y);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  let quartzBellows = [];

  function layoutQuartzBellows() {
    const specs = [
      { x: 56, y: H * 0.38, side: 1, angle: -0.14, arrayId: 0 },
      { x: 56, y: H * 0.56, side: 1, angle: -0.34, arrayId: 0 },
      { x: W - 56, y: H * 0.38, side: -1, angle: Math.PI + 0.14, arrayId: 1 },
      { x: W - 56, y: H * 0.56, side: -1, angle: Math.PI + 0.34, arrayId: 1 },
    ];
    if (quartzBellows.length === 0) {
      quartzBellows = specs.map((s) => ({
        x: s.x,
        y: s.y,
        side: s.side,
        angle: s.angle,
        arrayId: s.arrayId,
        charge: 0,
        cooldown: 0,
        pulse: 0,
      }));
    } else {
      specs.forEach((s, i) => {
        if (quartzBellows[i]) {
          quartzBellows[i].x = s.x;
          quartzBellows[i].y = s.y;
          quartzBellows[i].angle = s.angle;
        }
      });
    }
  }

  function activateQuartzBellows(qb, fromSync = false) {
    qb.cooldown = 1.6;
    qb.charge = 0;
    qb.pulse = 1;
    shake = Math.max(shake, fromSync ? 5 : 8);
    playCrackSound(Math.min(7, combo + 3));
    addForgeHeat(fromSync ? 55 : 85);

    // Synchronize partner bellows in the same array so they work together
    if (!fromSync) {
      setTimeout(() => {
        for (const other of quartzBellows) {
          if (other !== qb && other.arrayId === qb.arrayId && other.cooldown <= 0) {
            activateQuartzBellows(other, true);
          }
        }
      }, 160);
    }

    const speed = 760;
    const nx = qb.x + Math.cos(qb.angle) * 44;
    const ny = qb.y + Math.sin(qb.angle) * 44;
    gusts.push({
      x: nx,
      y: ny,
      vx: Math.cos(qb.angle) * speed,
      vy: Math.sin(qb.angle) * speed,
      r: 44,
      power: 1.15,
      life: 1.05,
      maxLife: 1.05,
      hitIds: new Set(),
      fromQuartz: true,
    });

    for (let i = 0; i < 16; i++) {
      const a = qb.angle + (Math.random() - 0.5) * 0.6;
      const spd = 200 + Math.random() * 280;
      particles.push({
        x: nx,
        y: ny,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 2.5 + Math.random() * 4,
        color: i % 2 === 0 ? "#e0aaff" : "#80ffea",
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        gravity: -20,
      });
    }
  }

  const HEARTH_TARGET_HEAT = 90;

  let hearths = [];

  function layoutHearths() {
    if (hearths.length === 0) {
      hearths = [
        { x: W * 0.34, y: H - 150, heat: 62, targetHeat: 75, flare: 0, label: "HEARTH I" },
        { x: W * 0.66, y: H - 150, heat: 68, targetHeat: 92, flare: 0, label: "HEARTH II" },
      ];
    } else {
      hearths[0].x = W * 0.34;
      hearths[0].y = H - 150;
      hearths[1].x = W * 0.66;
      hearths[1].y = H - 150;
    }
  }

  let outputChutes = [];

  function layoutOutputChutes() {
    if (outputChutes.length === 0) {
      outputChutes = [
        { x: 76, y: H * 0.23, side: 1, charge: 0, flash: 0, outputs: 0 },
        { x: W - 76, y: H * 0.23, side: -1, charge: 0, flash: 0, outputs: 0 },
      ];
    } else {
      outputChutes[0].x = 76;
      outputChutes[0].y = H * 0.23;
      outputChutes[1].x = W - 76;
      outputChutes[1].y = H * 0.23;
    }
  }

  function triggerChuteOutput(chute) {
    chute.charge = 0;
    chute.flash = 1;
    chute.outputs++;
    const bonus = 150 + wave * 25;
    score += bonus;
    if (score > bestScore) {
      bestScore = score;
      localStorage.setItem("geodeBellowsBest", String(bestScore));
    }
    playCrackSound(Math.min(7, combo + 4));
    updateHUD();

    popups.push({
      x: chute.x + chute.side * 42,
      y: chute.y + 8,
      text: `CHUTE +${bonus}`,
      color: "#5ef2d6",
      life: 1.0,
      maxLife: 1.0,
      size: 20,
    });

    for (let i = 0; i < 14; i++) {
      const a = (chute.side > 0 ? 0.3 : Math.PI - 0.3) + (Math.random() - 0.5) * 0.8;
      const spd = 120 + Math.random() * 200;
      particles.push({
        x: chute.x + chute.side * 22,
        y: chute.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 3 + Math.random() * 4,
        color: i % 2 === 0 ? "#5ef2d6" : "#ffd166",
        life: 0.5 + Math.random() * 0.35,
        maxLife: 0.85,
        gravity: 160,
        shard: true,
        rot: Math.random() * Math.PI,
      });
    }
  }

  let pipeBlocks = [];

  function layoutPipeBlocks() {
    if (bladders.length < 4 || quartzBellows.length < 4) return;
    const leftX = (bladders[0].x + quartzBellows[0].x) * 0.5;
    const leftY = (bladders[0].y + quartzBellows[0].y) * 0.5;
    const rightX = (bladders[3].x + quartzBellows[2].x) * 0.5;
    const rightY = (bladders[3].y + quartzBellows[2].y) * 0.5;
    if (pipeBlocks.length === 0) {
      pipeBlocks = [
        { x: leftX, y: leftY, hp: 100, maxHp: 100, blocked: true, side: 0, flash: 0 },
        { x: rightX, y: rightY, hp: 100, maxHp: 100, blocked: true, side: 1, flash: 0 },
      ];
    } else {
      pipeBlocks[0].x = leftX;
      pipeBlocks[0].y = leftY;
      pipeBlocks[1].x = rightX;
      pipeBlocks[1].y = rightY;
    }
  }

  let geodes = [];
  let hazards = [];
  let gusts = [];
  let particles = [];
  let popups = [];
  let pipePulses = [];

  bestEl.textContent = String(bestScore);

  function resetGame() {
    score = 0;
    geodesCracked = 0;
    lives = 3;
    wave = 1;
    combo = 0;
    comboTimer = 0;
    forgeTemp = 120;
    systemPressure = 18;
    timeLeft = LEVEL_DURATION;
    shake = 0;
    spawnTimer = 0.4;
    hazardTimer = 6.5;
    layoutBladders();
    activeBladder = null;
    bladders.forEach((b) => {
      b.compress = 0;
      b.targetCompress = 0;
      b.charging = false;
      b.refill = 0;
      b.bounce = 0;
    });
    layoutQuartzBellows();
    quartzBellows.forEach((qb) => {
      qb.charge = 0;
      qb.cooldown = 0;
      qb.pulse = 0;
    });
    layoutHearths();
    hearths.forEach((h) => {
      h.heat = 72;
      h.flare = 0;
    });
    layoutOutputChutes();
    outputChutes.forEach((c) => {
      c.charge = 0;
      c.flash = 0;
      c.outputs = 0;
    });
    layoutPipeBlocks();
    pipeBlocks.forEach((pb) => {
      pb.hp = pb.maxHp;
      pb.blocked = true;
      pb.flash = 0;
    });
    geodes = [];
    hazards = [];
    gusts = [];
    particles = [];
    popups = [];
    pipePulses = [];
    player.x = W / 2;
    player.y = H - 78;
    player.vx = 0;
    player.vy = 0;
    player.facing = 1;
    player.walkPhase = 0;
    bellows.x = player.x;
    bellows.y = player.y - 18;
    bellows.squeeze = 0;
    bellows.charge = 0;
    bellows.charging = false;
    bellows.cooldown = 0;
    updateHUD();
  }

  function updateHUD() {
    scoreEl.textContent = String(score);
    bestEl.textContent = String(bestScore);
    waveEl.textContent = String(wave);
    updateTempHUD();
    if (combo > 1) {
      comboPill.classList.remove("hidden");
      comboEl.textContent = `x${combo}`;
    } else {
      comboPill.classList.add("hidden");
    }
    const hearts = livesBar.querySelectorAll(".heart");
    hearts.forEach((h, idx) => {
      h.classList.toggle("lost", idx >= lives);
    });
  }

  // Input handling
  let pointerX = W / 2;
  let pointerY = H / 2 - 120;

  function updateAim(x, y) {
    pointerX = x;
    pointerY = y;
    const dx = x - bellows.x;
    const dy = y - bellows.y;
    let angle = Math.atan2(dy, dx);
    // Clamp aim to upper hemisphere so bellows always points into the cave
    if (angle > -0.18 && angle <= Math.PI / 2) angle = -0.18;
    if (angle > Math.PI / 2 || angle < -Math.PI + 0.18) {
      if (angle > 0) angle = -Math.PI + 0.18;
      else angle = -Math.PI + 0.18;
    }
    bellows.angle = angle;
  }

  function startCharge() {
    if (mode !== "playing") return;
    ensureAudio();
    bellows.charging = true;
  }

  function releaseGust() {
    if (mode !== "playing" || !bellows.charging) return;
    const power = Math.max(0.28, Math.min(1, bellows.charge));
    bellows.charging = false;
    bellows.charge = 0;
    pressureFill.style.width = "0%";
    fireGust(power);
  }

  function updateTempHUD() {
    const pct = Math.max(0, Math.min(100, ((forgeTemp - 120) / (1000 - 120)) * 100));
    tempFill.style.width = `${pct.toFixed(1)}%`;
    tempEl.textContent = `${Math.round(forgeTemp)}°C`;
  }

  function addForgeHeat(amount) {
    forgeTemp = Math.min(1000, forgeTemp + amount);
    systemPressure = Math.min(100, systemPressure + amount * 0.65);
    updateTempHUD();
  }

  function fireGust(power) {
    if (bellows.cooldown > 0) return;
    bellows.cooldown = 0.11;
    bellows.squeeze = 1;
    shake = Math.max(shake, 3 + power * 5);
    playPuffSound(power);
    addForgeHeat(26 + power * 44);

    const nozzleDist = 66;
    const nx = bellows.x + Math.cos(bellows.angle) * nozzleDist;
    const ny = bellows.y + Math.sin(bellows.angle) * nozzleDist;
    const speed = 520 + power * 420;
    const radius = 26 + power * 28;

    gusts.push({
      x: nx,
      y: ny,
      vx: Math.cos(bellows.angle) * speed,
      vy: Math.sin(bellows.angle) * speed,
      r: radius,
      power,
      life: 0.72 + power * 0.25,
      maxLife: 0.72 + power * 0.25,
      hitIds: new Set(),
    });

    // Warm air / spark particles from nozzle
    const count = Math.floor(8 + power * 12);
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 0.55;
      const spd = (180 + Math.random() * 280) * (0.7 + power * 0.6);
      particles.push({
        x: nx,
        y: ny,
        vx: Math.cos(bellows.angle + spread) * spd,
        vy: Math.sin(bellows.angle + spread) * spd,
        r: 2 + Math.random() * 4,
        color: i % 3 === 0 ? "#ffd166" : "#80ffea",
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        gravity: -40,
      });
    }
  }

  window.addEventListener("pointermove", (e) => {
    updateAim(e.clientX, e.clientY);
  });

  canvas.addEventListener("pointerdown", (e) => {
    updateAim(e.clientX, e.clientY);
    const clickedBladder = mode === "playing" ? findNearestBladder(e.clientX, e.clientY, 54) : null;
    if (clickedBladder) {
      ensureAudio();
      clickedBladder.charging = true;
      activeBladder = clickedBladder;
      return;
    }
    startCharge();
  });

  window.addEventListener("pointerup", () => {
    if (activeBladder) {
      releaseBladder(activeBladder);
    }
    releaseGust();
  });

  window.addEventListener("keydown", (e) => {
    keys.add(e.code);
    if (e.code === "Space" && mode === "playing") {
      e.preventDefault();
      if (!e.repeat) startCharge();
    } else if (e.code === "KeyE" && mode === "playing" && !e.repeat) {
      const b = findNearestBladder(player.x, player.y, 110);
      if (b) {
        ensureAudio();
        b.charging = true;
        activeBladder = b;
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
    if (e.code === "Space" && mode === "playing") {
      e.preventDefault();
      releaseGust();
    } else if (e.code === "KeyE" && activeBladder) {
      releaseBladder(activeBladder);
    }
  });

  muteBtn.addEventListener("click", () => {
    muted = !muted;
    muteBtn.textContent = muted ? "🔇" : "🔊";
  });

  startBtn.addEventListener("click", () => {
    ensureAudio();
    resetGame();
    mode = "playing";
    startOverlay.classList.add("hidden");
    gameoverOverlay.classList.add("hidden");
    hud.classList.remove("hidden");
    pressureWrap.classList.remove("hidden");
  });

  restartBtn.addEventListener("click", () => {
    ensureAudio();
    resetGame();
    mode = "playing";
    gameoverOverlay.classList.add("hidden");
    levelCompleteOverlay.classList.add("hidden");
    hud.classList.remove("hidden");
    pressureWrap.classList.remove("hidden");
  });

  lcReplayBtn.addEventListener("click", () => {
    ensureAudio();
    resetGame();
    mode = "playing";
    levelCompleteOverlay.classList.add("hidden");
    gameoverOverlay.classList.add("hidden");
    hud.classList.remove("hidden");
    pressureWrap.classList.remove("hidden");
  });

  // Spawning
  let nextId = 1;

  function spawnGeode() {
    const prismaticChance = Math.min(0.18, 0.04 + wave * 0.015);
    let type =
      Math.random() < prismaticChance
        ? CRYSTAL_TYPES[4]
        : CRYSTAL_TYPES[Math.floor(Math.random() * 4)];

    const r = 30 + Math.random() * 14 + (type.prismatic ? 4 : 0);
    const x = Math.max(r + 36, Math.min(W - r - 36, Math.random() * W));
    const y = -r - 12;

    // Generate rocky polygon vertices
    const verts = [];
    const sides = 8 + Math.floor(Math.random() * 3);
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const jitter = 0.84 + Math.random() * 0.24;
      verts.push({ a, d: r * jitter });
    }

    geodes.push({
      id: nextId++,
      x,
      y,
      vx: (Math.random() - 0.5) * 32,
      vy: 28 + Math.random() * 24 + wave * 4,
      r,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.9,
      verts,
      type,
      energy: 0, // 0 -> type.hp
      flash: 0,
    });
  }

  function spawnHazard() {
    const r = 20 + Math.random() * 6;
    const x = Math.max(r + 40, Math.min(W - r - 40, Math.random() * W));
    const y = -r - 10;
    const dx = bellows.x - x;
    const dy = bellows.y - y;
    const len = Math.hypot(dx, dy) || 1;
    const spd = 80 + wave * 8;
    hazards.push({
      x,
      y,
      vx: (dx / len) * spd * 0.55,
      vy: Math.max(60, (dy / len) * spd),
      r,
      rot: 0,
      pushed: false,
      flash: 0,
    });
  }

  function crackGeode(g) {
    geodesCracked++;
    combo++;
    comboTimer = 2.6;
    const gain = Math.round(g.type.points * (1 + (combo - 1) * 0.35));
    score += gain;
    if (score > bestScore) {
      bestScore = score;
      localStorage.setItem("geodeBellowsBest", String(bestScore));
    }
    const newWave = 1 + Math.floor(geodesCracked / 6);
    if (newWave > wave) {
      wave = newWave;
      popups.push({
        x: W / 2,
        y: H * 0.28,
        text: `WAVE ${wave}`,
        color: "#5ef2d6",
        life: 1.2,
        maxLife: 1.2,
        size: 30,
      });
    }

    shake = Math.max(shake, g.type.prismatic ? 12 : 7);
    playCrackSound(combo);

    // Burst of crystal shards
    const count = g.type.prismatic ? 28 : 18;
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
      const spd = 90 + Math.random() * 240;
      particles.push({
        x: g.x,
        y: g.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 40,
        r: 3 + Math.random() * 5,
        color: i % 2 === 0 ? g.type.inner : g.type.core,
        life: 0.55 + Math.random() * 0.45,
        maxLife: 1.0,
        gravity: 210,
        shard: true,
        rot: Math.random() * Math.PI,
      });
    }

    popups.push({
      x: g.x,
      y: g.y - 10,
      text: `+${gain}`,
      color: g.type.core,
      life: 0.85,
      maxLife: 0.85,
      size: combo >= 3 ? 24 : 19,
    });

    updateHUD();
  }

  function damageBellows(x, y) {
    lives--;
    combo = 0;
    comboTimer = 0;
    shake = 14;
    playHitSound();
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 190;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 3 + Math.random() * 4,
        color: i % 2 === 0 ? "#ff4d6d" : "#ffd166",
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
        gravity: 160,
      });
    }
    updateHUD();
    if (lives <= 0) {
      mode = "gameover";
      finalScoreEl.textContent = String(score);
      finalGeodesEl.textContent = String(geodesCracked);
      finalBestEl.textContent = String(bestScore);
      hud.classList.add("hidden");
      pressureWrap.classList.add("hidden");
      gameoverOverlay.classList.remove("hidden");
    }
  }

  // Update loop
  function update(dt) {
    time += dt;
    shake = Math.max(0, shake - dt * 28);

    // Ambient dust motes always animate
    for (const m of dustMotes) {
      m.y += m.vy * dt;
      m.x += m.vx * dt + Math.sin(time * 1.2 + m.phase) * 8 * dt;
      if (m.y < -10) {
        m.y = H + 10;
        m.x = Math.random() * W;
      }
      if (m.x < -10) m.x = W + 10;
      if (m.x > W + 10) m.x = -10;
    }

    if (mode !== "playing") return;

    // Player movement around the crystal foundry floor
    let moveX = 0;
    let moveY = 0;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) moveX -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) moveX += 1;
    if (keys.has("KeyW") || keys.has("ArrowUp")) moveY -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) moveY += 1;

    if (moveX !== 0 && moveY !== 0) {
      const inv = 1 / Math.SQRT2;
      moveX *= inv;
      moveY *= inv;
    }

    const targetVx = moveX * player.speed;
    const targetVy = moveY * (player.speed * 0.65);
    player.vx += (targetVx - player.vx) * Math.min(1, dt * 12);
    player.vy += (targetVy - player.vy) * Math.min(1, dt * 12);
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Clamp player to the crystal foundry floor zone
    player.x = Math.max(48, Math.min(W - 48, player.x));
    player.y = Math.max(H - 170, Math.min(H - 68, player.y));

    const speedMag = Math.hypot(player.vx, player.vy);
    if (speedMag > 12) {
      player.walkPhase += dt * (speedMag * 0.045);
      if (Math.abs(player.vx) > 8) player.facing = player.vx > 0 ? 1 : -1;
    } else {
      player.walkPhase = 0;
    }

    // Keep bellows mounted to the player & re-aim toward pointer
    bellows.x = player.x + (Math.cos(bellows.angle) >= 0 ? 8 : -8);
    bellows.y = player.y - 18 + Math.sin(player.walkPhase) * 2.5;
    updateAim(pointerX, pointerY);

    // Update interactive air bladders
    for (const b of bladders) {
      if (b.refill > 0) b.refill = Math.max(0, b.refill - dt);
      if (b.bounce > 0) b.bounce = Math.max(0, b.bounce - dt * 2.2);
      if (b.charging) {
        b.targetCompress = Math.min(1, b.targetCompress + dt * (b.chargeRate || 1.45));
      }
      b.compress += (b.targetCompress - b.compress) * Math.min(1, dt * 14);
    }

    // Bellows charging & animation
    bellows.cooldown = Math.max(0, bellows.cooldown - dt);
    bellows.squeeze = Math.max(0, bellows.squeeze - dt * 4.8);
    if (bellows.charging) {
      bellows.charge = Math.min(1, bellows.charge + dt * 1.25);
      pressureFill.style.width = `${Math.round(bellows.charge * 100)}%`;
    }

    // Combo decay
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) {
        combo = 0;
        updateHUD();
      }
    }

    // Countdown timer challenge
    timeLeft = Math.max(0, timeLeft - dt);
    const secs = Math.ceil(timeLeft);
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    timerEl.textContent = `${mins}:${String(rem).padStart(2, "0")}`;
    timerPill.classList.toggle("urgent", timeLeft <= 20);
    if (timeLeft <= 0) {
      mode = "gameover";
      playHitSound();
      finalScoreEl.textContent = String(score);
      finalGeodesEl.textContent = String(geodesCracked);
      finalBestEl.textContent = String(bestScore);
      hud.classList.add("hidden");
      pressureWrap.classList.add("hidden");
      gameoverOverlay.classList.remove("hidden");
      return;
    }

    // Gentle forge cooling when no air is supplied
    if (forgeTemp > 120) {
      forgeTemp = Math.max(120, forgeTemp - dt * 24);
      updateTempHUD();
    }

    // Smoothly bleed system pressure toward idle baseline
    if (systemPressure > 15) {
      systemPressure = Math.max(15, systemPressure - dt * 22);
    }

    // Spawners
    spawnTimer -= dt;
    if (spawnTimer <= 0 && geodes.length < Math.min(9, 4 + wave)) {
      spawnGeode();
      spawnTimer = Math.max(0.85, 2.0 - wave * 0.12);
    }

    hazardTimer -= dt;
    if (hazardTimer <= 0) {
      spawnHazard();
      hazardTimer = Math.max(3.6, 7.2 - wave * 0.35);
    }

    // Update crystal pipe compressed-air pulses
    for (let i = pipePulses.length - 1; i >= 0; i--) {
      const pp = pipePulses[i];
      pp.t += pp.speed * dt;
      if (pp.t >= 0.5 && typeof pp.targetQuartz === "number") {
        const pb = pipeBlocks[pp.targetQuartz === 0 ? 0 : 1];
        if (pb && pb.blocked) {
          // Pulse is stopped by the blocked pipe
          pb.flash = 0.8;
          pipePulses.splice(i, 1);
          continue;
        }
      }
      if (pp.t >= 1) {
        if (typeof pp.targetQuartz === "number" && quartzBellows[pp.targetQuartz]) {
          const qb = quartzBellows[pp.targetQuartz];
          if (qb.cooldown <= 0) {
            qb.charge = Math.min(1, qb.charge + 0.52);
            qb.pulse = Math.max(qb.pulse, 0.45);
            if (qb.charge >= 1) activateQuartzBellows(qb);
          }
        }
        pipePulses.splice(i, 1);
      }
    }

    // Update two linked hearths (cool down slowly, equalize heat across thermal link)
    if (hearths.length === 2) {
      const [h1, h2] = hearths;
      const coolRate = 5.5 + wave * 0.35;
      h1.heat = Math.max(0, h1.heat - dt * coolRate);
      h2.heat = Math.max(0, h2.heat - dt * coolRate);
      h1.flare = Math.max(0, h1.flare - dt * 2.5);
      h2.flare = Math.max(0, h2.flare - dt * 2.5);

      // Share heat between the two linked hearths
      const diff = (h1.heat - h2.heat) * Math.min(1, dt * 1.4);
      h1.heat -= diff;
      h2.heat += diff;

      // Sync ambient forge temperature upward slightly when hearths are blazing
      const avgHeat = (h1.heat + h2.heat) * 0.5;
      if (avgHeat > 60) {
        forgeTemp = Math.min(1000, forgeTemp + dt * 18);
        updateTempHUD();
      }

      // Update Final Puzzle objective checklist
      const clearedPipes = pipeBlocks.filter((pb) => !pb.blocked).length;
      const litHearths = (h1.heat >= h1.targetHeat ? 1 : 0) + (h2.heat >= h2.targetHeat ? 1 : 0);
      const totalChutes = outputChutes.reduce((sum, c) => sum + c.outputs, 0);

      objPipesEl.textContent = `Pipes ${clearedPipes}/2`;
      objPipesEl.classList.toggle("done", clearedPipes >= 2);
      objHearthsEl.textContent = `Hearths ${litHearths}/2`;
      objHearthsEl.classList.toggle("done", litHearths >= 2);
      objChutesEl.textContent = `Chute ${Math.min(1, totalChutes)}/1`;
      objChutesEl.classList.toggle("done", totalChutes >= 1);

      // Check Final Puzzle completion: all systems balanced together
      if (clearedPipes >= 2 && litHearths >= 2 && totalChutes >= 1) {
        mode = "complete";
        playCrackSound(6);
        setTimeout(() => playCrackSound(7), 140);
        lcScoreEl.textContent = String(score);
        lcGeodesEl.textContent = String(geodesCracked);
        lcTempEl.textContent = `${Math.round(forgeTemp)}°C`;
        lcPipesEl.textContent = `${clearedPipes}/2 ✓`;
        lcHearthsEl.textContent = `${litHearths}/2 ✓`;
        lcChutesEl.textContent = `${totalChutes}/1+ ✓`;
        const remSecs = Math.ceil(timeLeft);
        lcTimeEl.textContent = `${Math.floor(remSecs / 60)}:${String(remSecs % 60).padStart(2, "0")}`;
        hud.classList.add("hidden");
        pressureWrap.classList.add("hidden");
        levelCompleteOverlay.classList.remove("hidden");
        return;
      }
    }

    // Update output chutes
    for (const c of outputChutes) {
      if (c.flash > 0) c.flash = Math.max(0, c.flash - dt * 2.8);
      if (c.starved > 0) c.starved = Math.max(0, c.starved - dt * 1.8);
      if (c.charge > 0) c.charge = Math.max(0, c.charge - dt * 0.08);
    }

    // Update quartz-facet bellows
    for (const qb of quartzBellows) {
      if (qb.cooldown > 0) qb.cooldown = Math.max(0, qb.cooldown - dt);
      if (qb.pulse > 0) qb.pulse = Math.max(0, qb.pulse - dt * 2.5);
      if (qb.charge > 0 && qb.cooldown <= 0) {
        qb.charge = Math.max(0, qb.charge - dt * 0.25);
      }
    }

    // Gusts
    for (let i = gusts.length - 1; i >= 0; i--) {
      const gu = gusts[i];
      gu.x += gu.vx * dt;
      gu.y += gu.vy * dt;
      gu.vx *= 1 - dt * 1.3;
      gu.vy *= 1 - dt * 1.3;
      gu.r += dt * (46 + gu.power * 34);
      gu.life -= dt;
      if (gu.life <= 0) {
        gusts.splice(i, 1);
        continue;
      }

      // Clear blocked crystal pipes with airflow gusts
      for (const pb of pipeBlocks) {
        if (!pb.blocked) continue;
        const d = Math.hypot(pb.x - gu.x, pb.y - gu.y);
        if (d < gu.r + 28) {
          pb.hp -= dt * (110 + gu.power * 90);
          pb.flash = 0.85;
          if (pb.hp <= 0) {
            pb.blocked = false;
            pb.hp = 0;
            score += 120;
            if (score > bestScore) {
              bestScore = score;
              localStorage.setItem("geodeBellowsBest", String(bestScore));
            }
            updateHUD();
            playCrackSound(5);
            popups.push({
              x: pb.x,
              y: pb.y - 16,
              text: "PIPE CLEARED +120",
              color: "#5ef2d6",
              life: 1.0,
              maxLife: 1.0,
              size: 17,
            });
            for (let k = 0; k < 14; k++) {
              const a = Math.random() * Math.PI * 2;
              const spd = 90 + Math.random() * 190;
              particles.push({
                x: pb.x,
                y: pb.y,
                vx: Math.cos(a) * spd,
                vy: Math.sin(a) * spd,
                r: 3 + Math.random() * 4,
                color: k % 2 === 0 ? "#ff6b35" : "#48bfe3",
                life: 0.45 + Math.random() * 0.25,
                maxLife: 0.7,
                gravity: 170,
                shard: true,
                rot: Math.random() * Math.PI,
              });
            }
          }
        }
      }

      // Deliver airflow into output chutes (competing for limited airflow supply)
      for (let ci = 0; ci < outputChutes.length; ci++) {
        const c = outputChutes[ci];
        const d = Math.hypot(c.x - gu.x, c.y - gu.y);
        if (d < gu.r + 44) {
          const gain = dt * (1.2 + gu.power * 0.9);
          c.charge = Math.min(1, c.charge + gain);
          c.flash = Math.max(c.flash, 0.55);
          // Divert airflow away from the competing chute
          const other = outputChutes[ci === 0 ? 1 : 0];
          if (other) {
            other.charge = Math.max(0, other.charge - gain * 0.55);
            other.starved = 0.45;
          }
          if (c.charge >= 1) {
            triggerChuteOutput(c);
          }
        }
      }

      // Fan linked hearths when airflow passes over them
      for (const h of hearths) {
        const d = Math.hypot(h.x - gu.x, h.y - gu.y);
        if (d < gu.r + 42) {
          h.heat = Math.min(100, h.heat + dt * (65 + gu.power * 55));
          h.flare = Math.max(h.flare, 0.7);
          addForgeHeat(dt * 42);
        }
      }

      // Activate quartz-facet bellows when air pressure reaches them
      if (!gu.fromQuartz) {
        for (const qb of quartzBellows) {
          if (qb.cooldown > 0) continue;
          const d = Math.hypot(qb.x - gu.x, qb.y - gu.y);
          if (d < gu.r + 44) {
            qb.charge = Math.min(1, qb.charge + 0.55 + gu.power * 0.6);
            qb.pulse = Math.max(qb.pulse, 0.5);
            if (qb.charge >= 1) {
              activateQuartzBellows(qb);
            }
          }
        }
      }

      // Hit geodes
      for (let j = geodes.length - 1; j >= 0; j--) {
        const g = geodes[j];
        if (gu.hitIds.has(g.id)) continue;
        const dx = g.x - gu.x;
        const dy = g.y - gu.y;
        if (Math.hypot(dx, dy) < gu.r + g.r) {
          gu.hitIds.add(g.id);
          const push = 160 + gu.power * 260;
          const dist = Math.hypot(dx, dy) || 1;
          g.vx += (dx / dist) * push * 0.35 + (gu.vx * 0.18);
          g.vy += (dy / dist) * push * 0.35 + (gu.vy * 0.12) - 45;
          g.vrot += (Math.random() - 0.5) * 4;
          g.energy += 42 + gu.power * 75;
          g.flash = 1;

          // Sparkle feedback on hit
          for (let k = 0; k < 5; k++) {
            particles.push({
              x: g.x + (Math.random() - 0.5) * g.r,
              y: g.y + (Math.random() - 0.5) * g.r,
              vx: (Math.random() - 0.5) * 140,
              vy: (Math.random() - 0.5) * 140,
              r: 2 + Math.random() * 2.5,
              color: g.type.core,
              life: 0.3,
              maxLife: 0.3,
              gravity: 60,
            });
          }

          if (g.energy >= g.type.hp) {
            crackGeode(g);
            geodes.splice(j, 1);
          }
        }
      }

      // Deflect hazards
      for (let j = hazards.length - 1; j >= 0; j--) {
        const hz = hazards[j];
        const dx = hz.x - gu.x;
        const dy = hz.y - gu.y;
        if (Math.hypot(dx, dy) < gu.r + hz.r + 6) {
          const dist = Math.hypot(dx, dy) || 1;
          hz.vx += (dx / dist) * 320 + gu.vx * 0.45;
          hz.vy += (dy / dist) * 320 + gu.vy * 0.35 - 120;
          hz.pushed = true;
          hz.flash = 1;
        }
      }
    }

    // Geodes
    for (let i = geodes.length - 1; i >= 0; i--) {
      const g = geodes[i];
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.vx *= 1 - dt * 0.5;
      g.vy += 12 * dt;
      g.rot += g.vrot * dt;
      g.flash = Math.max(0, g.flash - dt * 4);

      // Bounce softly off cave side walls
      if (g.x < g.r + 16) {
        g.x = g.r + 16;
        g.vx = Math.abs(g.vx) * 0.8;
      } else if (g.x > W - g.r - 16) {
        g.x = W - g.r - 16;
        g.vx = -Math.abs(g.vx) * 0.8;
      }

      if (g.y > H + g.r + 30) {
        geodes.splice(i, 1);
        combo = 0;
        comboTimer = 0;
        updateHUD();
      }
    }

    // Hazards
    for (let i = hazards.length - 1; i >= 0; i--) {
      const hz = hazards[i];
      hz.x += hz.vx * dt;
      hz.y += hz.vy * dt;
      hz.rot += dt * 2.8;
      hz.flash = Math.max(0, hz.flash - dt * 4);

      if (hz.x < -60 || hz.x > W + 60 || hz.y < -80 || hz.y > H + 80) {
        hazards.splice(i, 1);
        continue;
      }

      // Check hit against bellows
      const d = Math.hypot(hz.x - bellows.x, hz.y - bellows.y);
      if (d < hz.r + 42) {
        damageBellows(hz.x, hz.y);
        hazards.splice(i, 1);
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.gravity || 0) * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // Floating score popups
    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.y -= 42 * dt;
      pop.life -= dt;
      if (pop.life <= 0) popups.splice(i, 1);
    }
  }

  // Rendering
  function drawCrystal(c) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.angle);

    const pulse = 0.85 + Math.sin(time * 1.6 + c.phase) * 0.15;
    const hw = c.width / 2;

    ctx.shadowColor = c.color;
    ctx.shadowBlur = 18 * pulse;

    const grad = ctx.createLinearGradient(0, -hw, c.len, hw);
    grad.addColorStop(0, c.color);
    grad.addColorStop(0.65, c.highlight);
    grad.addColorStop(1, "#ffffff");

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -hw);
    ctx.lineTo(c.len * 0.72, -hw * 0.82);
    ctx.lineTo(c.len, 0);
    ctx.lineTo(c.len * 0.72, hw * 0.82);
    ctx.lineTo(0, hw);
    ctx.closePath();
    ctx.fill();

    // Inner facet shine
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ctx.beginPath();
    ctx.moveTo(0, -hw * 0.2);
    ctx.lineTo(c.len * 0.72, -hw * 0.6);
    ctx.lineTo(c.len, 0);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawForgeArchitecture() {
    // Distant cavern archways framing 3 connected forge areas
    const bays = [
      { cx: W * 0.2, y: H * 0.62, rx: W * 0.14, ry: H * 0.3, glow: "rgba(155, 93, 229, 0.18)" },
      { cx: W * 0.5, y: H * 0.56, rx: W * 0.18, ry: H * 0.38, glow: "rgba(94, 242, 214, 0.14)" },
      { cx: W * 0.8, y: H * 0.62, rx: W * 0.14, ry: H * 0.3, glow: "rgba(241, 91, 181, 0.16)" },
    ];

    for (const b of bays) {
      // Soft glowing recess inside each forge chamber
      const rad = ctx.createRadialGradient(b.cx, b.y, 12, b.cx, b.y, Math.max(b.rx, b.ry));
      rad.addColorStop(0, b.glow);
      rad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = rad;
      ctx.beginPath();
      ctx.ellipse(b.cx, b.y, b.rx, b.ry, 0, Math.PI, 0, false);
      ctx.lineTo(b.cx + b.rx, H);
      ctx.lineTo(b.cx - b.rx, H);
      ctx.closePath();
      ctx.fill();

      // Carved stone archway rim
      ctx.strokeStyle = "rgba(180, 145, 255, 0.16)";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.ellipse(b.cx, b.y, b.rx, b.ry, 0, Math.PI, 0, false);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 209, 102, 0.18)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(b.cx, b.y, b.rx - 7, b.ry - 7, 0, Math.PI, 0, false);
      ctx.stroke();
    }

    // Two stone & brass dividing pillars between forge chambers
    const pillars = [W * 0.34, W * 0.66];
    for (const px of pillars) {
      const pGrad = ctx.createLinearGradient(px - 18, 0, px + 18, 0);
      pGrad.addColorStop(0, "#120926");
      pGrad.addColorStop(0.5, "#261748");
      pGrad.addColorStop(1, "#0f0720");
      ctx.fillStyle = pGrad;
      ctx.fillRect(px - 18, 0, 36, H - 40);

      // Brass band rings on pillars
      ctx.fillStyle = "rgba(201, 151, 56, 0.35)";
      for (const py of [H * 0.28, H * 0.56, H * 0.78]) {
        ctx.fillRect(px - 22, py, 44, 6);
      }
    }

    // Connected stone catwalk bridge linking the three forge areas
    const catY = H - 96;
    ctx.fillStyle = "rgba(24, 14, 48, 0.78)";
    ctx.fillRect(0, catY, W, 10);
    ctx.fillStyle = "rgba(255, 209, 102, 0.22)";
    ctx.fillRect(0, catY, W, 2);

    // Subtle bridge railing posts
    ctx.fillStyle = "rgba(180, 145, 255, 0.18)";
    for (let x = 40; x < W; x += 64) {
      ctx.fillRect(x, catY - 10, 3, 10);
    }

    // Hanging crystal lantern chandeliers inside each chamber
    const lanterns = [
      { x: W * 0.2, y: H * 0.2, c: "#d37dff" },
      { x: W * 0.5, y: H * 0.14, c: "#5ef2d6" },
      { x: W * 0.8, y: H * 0.2, c: "#ff6ec7" },
    ];
    for (const l of lanterns) {
      ctx.strokeStyle = "rgba(255, 209, 102, 0.3)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(l.x, 0);
      ctx.lineTo(l.x, l.y);
      ctx.stroke();

      ctx.save();
      ctx.fillStyle = l.c;
      ctx.shadowColor = l.c;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(l.x, l.y - 8);
      ctx.lineTo(l.x + 7, l.y + 4);
      ctx.lineTo(l.x, l.y + 14);
      ctx.lineTo(l.x - 7, l.y + 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawCaveBackground() {
    // Rich twilight-crystal cavern gradient
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.32, 40, W * 0.5, H * 0.55, Math.max(W, H) * 0.8);
    bg.addColorStop(0, "#2f195f");
    bg.addColorStop(0.42, "#1c103d");
    bg.addColorStop(0.75, "#110828");
    bg.addColorStop(1, "#070312");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Soft colourful nebula light pools
    const pools = [
      { x: W * 0.16, y: H * 0.75, r: W * 0.34, c: "rgba(155, 93, 229, 0.18)" },
      { x: W * 0.84, y: H * 0.72, r: W * 0.34, c: "rgba(0, 245, 212, 0.14)" },
      { x: W * 0.5, y: H * 0.18, r: W * 0.3, c: "rgba(241, 91, 181, 0.14)" },
    ];
    for (const p of pools) {
      const g = ctx.createRadialGradient(p.x, p.y, 10, p.x, p.y, p.r);
      g.addColorStop(0, p.c);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    drawForgeArchitecture();

    // Stalactites on ceiling
    ctx.fillStyle = "#0e0620";
    for (const s of stalactites) {
      ctx.beginPath();
      ctx.moveTo(s.x - s.w / 2, 0);
      ctx.lineTo(s.x + s.w / 2, 0);
      ctx.lineTo(s.x, s.h);
      ctx.closePath();
      ctx.fill();
    }

    // Glowing crystal clusters
    for (const c of caveCrystals) {
      drawCrystal(c);
    }

    // Dark cavern floor rim
    ctx.fillStyle = "#0c051c";
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, H - 52);
    ctx.quadraticCurveTo(W * 0.25, H - 22, W * 0.5, H - 36);
    ctx.quadraticCurveTo(W * 0.75, H - 52, W, H - 28);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    // Floating bioluminescent dust motes
    for (const m of dustMotes) {
      const alpha = 0.28 + Math.sin(time * 2.2 + m.phase) * 0.2;
      ctx.fillStyle = m.color;
      ctx.globalAlpha = Math.max(0.08, alpha);
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawGeode(g) {
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.rot);

    const ratio = Math.min(1, g.energy / g.type.hp);

    // Outer rock shell
    ctx.shadowColor = g.type.glow;
    ctx.shadowBlur = 10 + ratio * 26;
    ctx.fillStyle = g.flash > 0.2 ? "#fff4ff" : "#3a2e4f";
    ctx.strokeStyle = "#1b122b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    g.verts.forEach((v, idx) => {
      const px = Math.cos(v.a) * v.d;
      const py = Math.sin(v.a) * v.d;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing inner crystal core peeking through cracks
    ctx.fillStyle = g.type.inner;
    ctx.beginPath();
    g.verts.forEach((v, idx) => {
      const scale = 0.36 + ratio * 0.36;
      const px = Math.cos(v.a) * v.d * scale;
      const py = Math.sin(v.a) * v.d * scale;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fill();

    // Bright highlight heart
    ctx.fillStyle = g.type.core;
    ctx.globalAlpha = 0.65 + ratio * 0.35;
    ctx.beginPath();
    ctx.arc(0, 0, g.r * (0.16 + ratio * 0.16), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Crack lines as energy grows
    if (ratio > 0.22) {
      ctx.strokeStyle = g.type.core;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(g.r * 0.72, -g.r * 0.22);
      if (ratio > 0.5) {
        ctx.moveTo(0, 0);
        ctx.lineTo(-g.r * 0.65, g.r * 0.35);
      }
      if (ratio > 0.75) {
        ctx.moveTo(0, 0);
        ctx.lineTo(g.r * 0.18, g.r * 0.75);
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawHazard(hz) {
    ctx.save();
    ctx.translate(hz.x, hz.y);
    ctx.rotate(hz.rot);
    ctx.shadowColor = hz.pushed ? "#5ef2d6" : "#ff4d6d";
    ctx.shadowBlur = 16;
    ctx.fillStyle = hz.flash > 0.2 ? "#fff" : hz.pushed ? "#48bfe3" : "#2d0b1e";
    ctx.strokeStyle = hz.pushed ? "#80ffea" : "#ff4d6d";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const d = i % 2 === 0 ? hz.r * 1.15 : hz.r * 0.55;
      if (i === 0) ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
      else ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawGust(gu) {
    const t = gu.life / gu.maxLife;
    ctx.save();
    ctx.strokeStyle = gu.power > 0.7 ? `rgba(255, 209, 102, ${t * 0.85})` : `rgba(128, 255, 234, ${t * 0.8})`;
    ctx.lineWidth = 3 + gu.power * 4;
    ctx.shadowColor = gu.power > 0.7 ? "#ffd166" : "#5ef2d6";
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(gu.x, gu.y, gu.r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 255, 255, ${t * 0.55})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(gu.x, gu.y, gu.r * 0.65, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawPipeBlocks() {
    for (const pb of pipeBlocks) {
      if (!pb.blocked) continue;
      pb.flash = Math.max(0, pb.flash - 0.08);
      const ratio = Math.max(0, pb.hp / pb.maxHp);

      ctx.save();
      ctx.translate(pb.x, pb.y);

      // Warning pulse ring
      ctx.strokeStyle = `rgba(255, 77, 109, ${0.4 + Math.sin(time * 7) * 0.25})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 26 + Math.sin(time * 6) * 3, 0, Math.PI * 2);
      ctx.stroke();

      // Dark obsidian slag plug blocking the pipe
      ctx.fillStyle = pb.flash > 0.2 ? "#fff4e6" : "#2d1224";
      ctx.strokeStyle = "#ff4d6d";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const r = i % 2 === 0 ? 19 : 13;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Integrity bar below blockage
      ctx.fillStyle = "rgba(10, 6, 20, 0.85)";
      ctx.beginPath();
      ctx.roundRect(-20, 24, 40, 5, 2.5);
      ctx.fill();
      ctx.fillStyle = "#ff6b35";
      ctx.beginPath();
      ctx.roundRect(-20, 24, 40 * ratio, 5, 2.5);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawPressureGauges() {
    const gauges = [
      { x: W * 0.34, y: H * 0.56, label: "LEFT PSI", val: systemPressure * (0.9 + (hearths[0] ? hearths[0].heat / 600 : 0)) },
      { x: W * 0.66, y: H * 0.56, label: "RIGHT PSI", val: systemPressure * (0.9 + (hearths[1] ? hearths[1].heat / 600 : 0)) },
    ];

    for (const g of gauges) {
      const psi = Math.max(0, Math.min(100, g.val));
      const ratio = psi / 100;
      const needleAngle = -Math.PI * 0.8 + ratio * Math.PI * 1.6;

      ctx.save();
      ctx.translate(g.x, g.y);

      // Brass casing
      ctx.fillStyle = "#160d2b";
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 3;
      ctx.shadowColor = ratio > 0.72 ? "#ff6ec7" : "#5ef2d6";
      ctx.shadowBlur = 8 + ratio * 12;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Colored pressure arc zones
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#5ef2d6";
      ctx.beginPath();
      ctx.arc(0, 0, 19, -Math.PI * 0.8, -Math.PI * 0.25);
      ctx.stroke();
      ctx.strokeStyle = "#ffd166";
      ctx.beginPath();
      ctx.arc(0, 0, 19, -Math.PI * 0.25, Math.PI * 0.3);
      ctx.stroke();
      ctx.strokeStyle = "#ff4d94";
      ctx.beginPath();
      ctx.arc(0, 0, 19, Math.PI * 0.3, Math.PI * 0.8);
      ctx.stroke();

      // Animated needle
      ctx.save();
      ctx.rotate(needleAngle);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, 5);
      ctx.lineTo(0, -17);
      ctx.stroke();
      ctx.restore();

      // Center brass pin
      ctx.fillStyle = "#ffd166";
      ctx.beginPath();
      ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Live PSI readout
      ctx.fillStyle = "#f7f3ff";
      ctx.font = '800 9px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(`${Math.round(psi)} PSI`, 0, 17);

      ctx.restore();
    }
  }

  function drawOutputChutes() {
    for (const c of outputChutes) {
      ctx.save();
      ctx.translate(c.x, c.y);

      const glow = 8 + c.charge * 18 + c.flash * 22;
      ctx.shadowColor = "#5ef2d6";
      ctx.shadowBlur = glow;

      // Tapered brass & crystal chute funnel
      ctx.save();
      ctx.scale(c.side, 1);
      const grad = ctx.createLinearGradient(-26, -24, 28, 24);
      grad.addColorStop(0, "#4d351b");
      grad.addColorStop(0.55, "#c99738");
      grad.addColorStop(1, "#5ef2d6");
      ctx.fillStyle = grad;
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-26, -28);
      ctx.lineTo(18, -16);
      ctx.lineTo(28, -22);
      ctx.lineTo(28, 22);
      ctx.lineTo(18, 16);
      ctx.lineTo(-26, 28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing intake mouth
      ctx.fillStyle = c.flash > 0.2 ? "#ffffff" : "rgba(94, 242, 214, 0.65)";
      ctx.beginPath();
      ctx.ellipse(26, 0, 5, 19, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Charge bar below chute
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(10, 6, 20, 0.85)";
      ctx.beginPath();
      ctx.roundRect(-24, 30, 48, 6, 3);
      ctx.fill();
      ctx.fillStyle = c.starved > 0.05 ? "#ff4d6d" : "#5ef2d6";
      ctx.beginPath();
      ctx.roundRect(-24, 30, 48 * c.charge, 6, 3);
      ctx.fill();

      if (c.starved > 0.08) {
        ctx.fillStyle = "#ff85b3";
        ctx.font = '800 9px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("DIVERTED", 0, 48);
      }

      ctx.restore();
    }
  }

  function drawHearths() {
    if (hearths.length < 2) return;
    const [h1, h2] = hearths;
    const linkHeat = Math.min(h1.heat, h2.heat) / 100;

    // Glowing thermal link bridge connecting the two hearths
    ctx.save();
    ctx.strokeStyle = `rgba(255, 165, 90, ${0.2 + linkHeat * 0.55})`;
    ctx.lineWidth = 4 + linkHeat * 4;
    ctx.shadowColor = "#ff9f1c";
    ctx.shadowBlur = 10 + linkHeat * 14;
    ctx.beginPath();
    ctx.moveTo(h1.x, h1.y + 6);
    ctx.quadraticCurveTo(W * 0.5, h1.y + 30, h2.x, h2.y + 6);
    ctx.stroke();

    // Flowing ember dashes along the link
    ctx.setLineDash([8, 12]);
    ctx.lineDashOffset = -time * (45 + linkHeat * 80);
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    for (const h of hearths) {
      const ratio = Math.max(0, Math.min(1, h.heat / 100));
      const flameH = 14 + ratio * 38 + h.flare * 12 + Math.sin(time * 12 + h.x) * 4;

      ctx.save();
      ctx.translate(h.x, h.y);

      // Flame glow
      ctx.shadowColor = ratio > 0.55 ? "#ff9f1c" : "#ff6b35";
      ctx.shadowBlur = 12 + ratio * 24 + h.flare * 12;

      // Outer flame
      const fGrad = ctx.createLinearGradient(0, 0, 0, -flameH);
      fGrad.addColorStop(0, ratio > 0.3 ? "#ff5e3a" : "#7d3c3c");
      fGrad.addColorStop(0.55, ratio > 0.3 ? "#ffd166" : "#b86b35");
      fGrad.addColorStop(1, ratio > 0.7 ? "#80ffea" : "#fff5cc");
      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.moveTo(-18, 0);
      ctx.quadraticCurveTo(-20, -flameH * 0.55, 0, -flameH);
      ctx.quadraticCurveTo(20, -flameH * 0.55, 18, 0);
      ctx.closePath();
      ctx.fill();

      ctx.shadowBlur = 0;

      // Ornate stone & brass crucible basin
      ctx.fillStyle = "#2b1c3d";
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-26, -2);
      ctx.lineTo(26, -2);
      ctx.lineTo(20, 14);
      ctx.lineTo(-20, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Mini heat bar under hearth
      ctx.fillStyle = "rgba(10, 6, 20, 0.85)";
      ctx.beginPath();
      ctx.roundRect(-24, 19, 48, 6, 3);
      ctx.fill();
      ctx.fillStyle = ratio > 0.65 ? "#5ef2d6" : ratio > 0.35 ? "#ffd166" : "#ff4d6d";
      ctx.beginPath();
      ctx.roundRect(-24, 19, 48 * ratio, 6, 3);
      ctx.fill();

      // Target temperature tick mark (unique per hearth)
      const target = h.targetHeat || HEARTH_TARGET_HEAT;
      const targetX = -24 + 48 * (target / 100);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(targetX - 1, 17, 2, 10);

      // Target temperature label
      ctx.fillStyle = h.heat >= target ? "#5ef2d6" : "#ffd166";
      ctx.font = '800 9px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(`GOAL ${target}%`, 0, 36);

      ctx.restore();
    }
  }

  function drawCrystalPipe(x1, y1, x2, y2, tint) {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const len = Math.hypot(x2 - x1, y2 - y1);

    ctx.save();
    ctx.translate(x1, y1);
    ctx.rotate(angle);

    // Outer glass crystal shell
    ctx.fillStyle = "rgba(180, 235, 255, 0.16)";
    ctx.strokeStyle = tint;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(0, -8, len, 16, 4);
    ctx.fill();
    ctx.stroke();

    // Inner specular highlight
    ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
    ctx.fillRect(6, -5, Math.max(0, len - 12), 3);

    // Brass flange collars at both ends and midpoint
    ctx.fillStyle = "#c99738";
    ctx.strokeStyle = "#5c3d1e";
    ctx.lineWidth = 1.2;
    const collars = len > 180 ? [0, len * 0.5, len - 10] : [0, len - 10];
    for (const cx of collars) {
      ctx.beginPath();
      ctx.roundRect(cx, -11, 10, 22, 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawCrystalPipes() {
    if (bladders.length < 3 || quartzBellows.length < 2) return;
    const [leftB, midB, rightB] = bladders;
    const [leftQ, rightQ] = quartzBellows;

    // Horizontal manifold connecting the three floor air bladders
    drawCrystalPipe(leftB.x, leftB.y + 4, midB.x, midB.y + 4, "rgba(130, 220, 255, 0.65)");
    drawCrystalPipe(midB.x, midB.y + 4, rightB.x, rightB.y + 4, "rgba(130, 220, 255, 0.65)");

    // Riser crystal pipes connecting side air bladders to quartz-facet bellows
    drawCrystalPipe(leftB.x, leftB.y - 10, leftQ.x, leftQ.y, "rgba(211, 125, 255, 0.68)");
    drawCrystalPipe(rightB.x, rightB.y - 10, rightQ.x, rightQ.y, "rgba(255, 110, 199, 0.68)");

    // Traveling compressed-air pressure pulses inside the crystal pipes
    for (const pp of pipePulses) {
      const px = pp.x1 + (pp.x2 - pp.x1) * pp.t;
      const py = pp.y1 + (pp.y2 - pp.y1) * pp.t;
      ctx.save();
      ctx.fillStyle = pp.color;
      ctx.shadowColor = pp.color;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawAirflowCurve(x1, y1, cx, cy, x2, y2, color, boost) {
    ctx.save();
    // Subtle translucent base conduit
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.14 + boost * 0.25;
    ctx.lineWidth = 4 + boost * 4;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(cx, cy, x2, y2);
    ctx.stroke();

    // Animated flowing dashes
    ctx.globalAlpha = 0.45 + boost * 0.5;
    ctx.lineWidth = 2 + boost * 1.8;
    ctx.setLineDash([12, 16]);
    ctx.lineDashOffset = -time * (70 + boost * 170);
    ctx.shadowColor = color;
    ctx.shadowBlur = 8 + boost * 12;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(cx, cy, x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Moving glowing airflow beads
    const beadCount = 3;
    for (let i = 0; i < beadCount; i++) {
      const t = ((time * (0.38 + boost * 0.55) + i / beadCount) % 1);
      const inv = 1 - t;
      const bx = inv * inv * x1 + 2 * inv * t * cx + t * t * x2;
      const by = inv * inv * y1 + 2 * inv * t * cy + t * t * y2;
      ctx.fillStyle = "#ffffff";
      ctx.globalAlpha = 0.55 + boost * 0.45;
      ctx.beginPath();
      ctx.arc(bx, by, 2.2 + boost * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawAirflowConnections() {
    if (bladders.length < 3 || quartzBellows.length < 2) return;
    const [leftB, midB, rightB] = bladders;
    const [leftQ, rightQ] = quartzBellows;

    const leftBoost = Math.max(leftB.compress, leftB.bounce, leftQ.pulse * 0.8);
    const rightBoost = Math.max(rightB.compress, rightB.bounce, rightQ.pulse * 0.8);
    const midBoost = Math.max(midB.compress, midB.bounce, bellows.charge * 0.8);

    // Left air bladder -> Left quartz-facet bellows
    drawAirflowCurve(
      leftB.x, leftB.y - 26,
      leftB.x * 0.45, (leftB.y + leftQ.y) * 0.52,
      leftQ.x, leftQ.y,
      "#c77dff",
      leftBoost
    );

    // Right air bladder -> Right quartz-facet bellows
    drawAirflowCurve(
      rightB.x, rightB.y - 26,
      rightB.x + (W - rightB.x) * 0.55, (rightB.y + rightQ.y) * 0.52,
      rightQ.x, rightQ.y,
      "#ff6ec7",
      rightBoost
    );

    // Center air bladder -> Left & right quartz-facet bellows
    drawAirflowCurve(
      midB.x, midB.y - 28,
      midB.x * 0.62, midB.y - 110,
      leftQ.x + 12, leftQ.y + 8,
      "#48cae4",
      midBoost * 0.8
    );
    drawAirflowCurve(
      midB.x, midB.y - 28,
      midB.x + (W - midB.x) * 0.38, midB.y - 110,
      rightQ.x - 12, rightQ.y + 8,
      "#48cae4",
      midBoost * 0.8
    );

    // Center air bladder -> Player's handheld bellows
    drawAirflowCurve(
      midB.x, midB.y - 20,
      (midB.x + bellows.x) * 0.5, Math.max(midB.y, bellows.y) + 28,
      bellows.x, bellows.y + 8,
      "#80ffea",
      midBoost
    );
  }

  function drawQuartzBellows() {
    for (const qb of quartzBellows) {
      ctx.save();
      ctx.translate(qb.x, qb.y);
      ctx.rotate(qb.angle);

      const scaleX = 1 - qb.pulse * 0.2;
      const glow = 8 + qb.charge * 22 + qb.pulse * 26;

      // Brass wall mount
      ctx.fillStyle = "#4d351b";
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-24, -28, 18, 56, 4);
      ctx.fill();
      ctx.stroke();

      // Quartz-facet accordion body
      ctx.save();
      ctx.scale(scaleX, 1);
      ctx.shadowColor = qb.cooldown > 0 ? "#5ef2d6" : "#d37dff";
      ctx.shadowBlur = glow;
      const qGrad = ctx.createLinearGradient(-8, -24, 34, 24);
      qGrad.addColorStop(0, "rgba(211, 125, 255, 0.82)");
      qGrad.addColorStop(0.55, "rgba(128, 255, 234, 0.9)");
      qGrad.addColorStop(1, "rgba(255, 255, 255, 0.95)");
      ctx.fillStyle = qGrad;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-8, -24);
      ctx.lineTo(14, -18);
      ctx.lineTo(36, -8);
      ctx.lineTo(44, 0);
      ctx.lineTo(36, 8);
      ctx.lineTo(14, 18);
      ctx.lineTo(-8, 24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner facet lines
      ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(4, -21);
      ctx.lineTo(4, 21);
      ctx.moveTo(18, -16);
      ctx.lineTo(18, 16);
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    }
  }

  function drawBladders() {
    for (const b of bladders) {
      ctx.save();
      ctx.translate(b.x, b.y);

      const squish = b.compress * 0.55;
      const spring = Math.sin(b.bounce * Math.PI * 3) * b.bounce * 0.25;
      const rx = b.rx * (1 + squish * 0.28 - spring * 0.2);
      const ry = Math.max(9, b.ry * (1 - squish + spring));
      const nearPlayer = mode === "playing" && b.refill <= 0 && Math.hypot(player.x - b.x, player.y - b.y) < 110;

      // Brass base plate
      ctx.fillStyle = "#5c3d1e";
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-rx * 0.92, 8, rx * 1.84, 10, 4);
      ctx.fill();
      ctx.stroke();

      // Glowing cushion body
      ctx.shadowColor = b.palette.glow;
      ctx.shadowBlur = b.charging ? 22 : nearPlayer ? 14 : 6;
      ctx.globalAlpha = b.refill > 0 ? 0.45 : 1;

      const grad = ctx.createRadialGradient(0, -ry * 0.4, 4, 0, 0, rx);
      grad.addColorStop(0, b.palette.gust);
      grad.addColorStop(0.55, b.palette.glow);
      grad.addColorStop(1, b.palette.body);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 8 - ry * 0.55, rx, ry, 0, Math.PI, 0, false);
      ctx.lineTo(rx, 8);
      ctx.lineTo(-rx, 8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Brass top nozzle valve
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#ffd166";
      ctx.beginPath();
      ctx.roundRect(-9, 8 - ry * 1.55 - 8, 18, 9, 3);
      ctx.fill();

      // Compression strength label on base plate
      ctx.fillStyle = "#fff5cc";
      ctx.font = '800 9px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(b.label || "1.0x", 0, 16);

      // Prompt badge when player is close
      if (nearPlayer && !b.charging) {
        ctx.fillStyle = "rgba(18, 11, 38, 0.85)";
        ctx.strokeStyle = "#5ef2d6";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(-16, -ry * 1.55 - 32, 32, 20, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#5ef2d6";
        ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("E", 0, -ry * 1.55 - 18);
      }

      ctx.restore();
    }
  }

  function drawPlayer() {
    ctx.save();
    ctx.translate(player.x, player.y);

    const bob = Math.abs(Math.sin(player.walkPhase)) * 5;
    const stride = Math.sin(player.walkPhase) * 8;

    // Ground shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
    ctx.beginPath();
    ctx.ellipse(0, 26, 22, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Flowing scarf behind the artisan
    ctx.save();
    ctx.fillStyle = "#ff6ec7";
    ctx.beginPath();
    ctx.moveTo(-6 * player.facing, -16 - bob);
    ctx.quadraticCurveTo(
      -20 * player.facing,
      -8 - bob + Math.sin(time * 6) * 4,
      -28 * player.facing,
      2 - bob + Math.sin(time * 6 + 1) * 5
    );
    ctx.lineTo(-18 * player.facing, 6 - bob);
    ctx.quadraticCurveTo(-12 * player.facing, -4 - bob, -2 * player.facing, -12 - bob);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Boots (animated walk cycle)
    ctx.fillStyle = "#3a221c";
    ctx.beginPath();
    ctx.roundRect(-12 + stride * 0.6, 12 - bob * 0.3, 10, 12, 4);
    ctx.roundRect(2 - stride * 0.6, 12 - bob * 0.3, 10, 12, 4);
    ctx.fill();

    // Leather foundry apron / tunic
    const coatGrad = ctx.createLinearGradient(0, -18 - bob, 0, 18 - bob);
    coatGrad.addColorStop(0, "#4f2c6b");
    coatGrad.addColorStop(1, "#2b1640");
    ctx.fillStyle = coatGrad;
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-15, -16 - bob, 30, 32, 10);
    ctx.fill();
    ctx.stroke();

    // Belt buckle
    ctx.fillStyle = "#ffd166";
    ctx.fillRect(-5, 0 - bob, 10, 5);

    // Head
    ctx.fillStyle = "#f4cbb2";
    ctx.beginPath();
    ctx.arc(0, -28 - bob, 13, 0, Math.PI * 2);
    ctx.fill();

    // Artisan hood / hair
    ctx.fillStyle = "#2d1a47";
    ctx.beginPath();
    ctx.arc(0, -31 - bob, 13.5, Math.PI * 0.95, Math.PI * 2.05);
    ctx.closePath();
    ctx.fill();

    // Glowing crystal goggles
    const lookX = Math.cos(bellows.angle) * 3;
    ctx.fillStyle = "#1a102b";
    ctx.beginPath();
    ctx.roundRect(-10 + lookX, -32 - bob, 20, 8, 4);
    ctx.fill();
    ctx.fillStyle = "#5ef2d6";
    ctx.shadowColor = "#5ef2d6";
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(-4.5 + lookX, -28 - bob, 2.8, 0, Math.PI * 2);
    ctx.arc(4.5 + lookX, -28 - bob, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.restore();
  }

  function drawBellows() {
    ctx.save();
    ctx.translate(bellows.x, bellows.y);

    // Subtle aim sightline when playing
    if (mode === "playing") {
      ctx.save();
      ctx.rotate(bellows.angle);
      const grad = ctx.createLinearGradient(68, 0, 260, 0);
      grad.addColorStop(0, "rgba(128, 255, 234, 0.35)");
      grad.addColorStop(1, "rgba(128, 255, 234, 0)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(72, 0);
      ctx.lineTo(250, 0);
      ctx.stroke();
      ctx.restore();
    }

    ctx.rotate(bellows.angle);

    // Compression factor from either firing squeeze or holding charge
    const compress = bellows.squeeze * 0.32 - bellows.charge * 0.14;
    const bodyWidth = 32 * (1 - compress);

    // Brass nozzle
    const nozzleGrad = ctx.createLinearGradient(26, -10, 70, 10);
    nozzleGrad.addColorStop(0, "#b07d2b");
    nozzleGrad.addColorStop(0.5, "#ffd166");
    nozzleGrad.addColorStop(1, "#e09f3e");
    ctx.fillStyle = nozzleGrad;
    ctx.beginPath();
    ctx.moveTo(22, -11);
    ctx.lineTo(68, -6);
    ctx.lineTo(68, 6);
    ctx.lineTo(22, 11);
    ctx.closePath();
    ctx.fill();

    // Nozzle charge glow
    if (bellows.charge > 0.05) {
      ctx.shadowColor = "#ffd166";
      ctx.shadowBlur = 18 * bellows.charge;
      ctx.fillStyle = `rgba(255, 235, 160, ${bellows.charge})`;
      ctx.beginPath();
      ctx.arc(68, 0, 5 + bellows.charge * 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Leather bellows accordion body
    const leatherGrad = ctx.createLinearGradient(-34, -bodyWidth, 24, bodyWidth);
    leatherGrad.addColorStop(0, "#5c2a4d");
    leatherGrad.addColorStop(0.5, "#8f3f6a");
    leatherGrad.addColorStop(1, "#451e3a");
    ctx.fillStyle = leatherGrad;
    ctx.beginPath();
    ctx.moveTo(-34, -bodyWidth * 0.72);
    ctx.lineTo(24, -13);
    ctx.lineTo(24, 13);
    ctx.lineTo(-34, bodyWidth * 0.72);
    ctx.closePath();
    ctx.fill();

    // Accordion ribs
    ctx.strokeStyle = "rgba(255, 209, 102, 0.4)";
    ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      const y = (i / 2.5) * bodyWidth * 0.6;
      ctx.beginPath();
      ctx.moveTo(-32, y * 1.05);
      ctx.lineTo(20, y * 0.45);
      ctx.stroke();
    }

    // Wood & brass side paddles
    ctx.fillStyle = "#4e2a1e";
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-42, -bodyWidth * 0.78 - 6, 68, 9, 5);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(-42, bodyWidth * 0.78 - 3, 68, 9, 5);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function render() {
    ctx.save();
    if (shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    }

    drawCaveBackground();

    for (const gu of gusts) drawGust(gu);
    for (const g of geodes) drawGeode(g);
    for (const hz of hazards) drawHazard(hz);

    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.shard) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.beginPath();
        ctx.moveTo(0, -p.r);
        ctx.lineTo(p.r * 0.7, 0);
        ctx.lineTo(0, p.r * 1.3);
        ctx.lineTo(-p.r * 0.7, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    drawCrystalPipes();
    drawPipeBlocks();
    drawOutputChutes();
    drawPressureGauges();
    drawHearths();
    drawAirflowConnections();
    drawQuartzBellows();
    drawBladders();
    drawPlayer();
    drawBellows();

    for (const pop of popups) {
      const alpha = Math.max(0, pop.life / pop.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${pop.size}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = pop.color;
      ctx.shadowColor = pop.color;
      ctx.shadowBlur = 10;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    ctx.restore();
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  window.addEventListener("resize", resize);
  resize();
  requestAnimationFrame(loop);
})();
