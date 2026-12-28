// ResumeRadar — visual effects: entry gate, star-trail galaxy background, scroll reveals.
// Purely cosmetic. The app logic lives in app.js.

(() => {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const GATE_KEY = "resumeradar-entered";

  // ---------- Entry gate (shown once per browser session) ----------
  const gate = document.getElementById("gate");
  function enter() {
    sessionStorage.setItem(GATE_KEY, "1");
    gate.classList.add("leaving");
    document.body.classList.remove("locked");
    // let the gate start fading before the headline slides in
    setTimeout(() => document.body.classList.add("entered"), 250);
    setTimeout(() => gate.remove(), 1000);
  }
  if (sessionStorage.getItem(GATE_KEY)) {
    gate.remove();
    requestAnimationFrame(() => document.body.classList.add("entered"));
  } else {
    document.body.classList.add("locked");
    document.getElementById("enterBtn").addEventListener("click", enter);
    document.getElementById("skipGate").addEventListener("click", enter);
  }

  // ---------- Scroll reveal ----------
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }),
    { threshold: 0.12 }
  );
  document.querySelectorAll(".reveal").forEach((el) => io.observe(el));

  // ---------- Galaxy: thousands of stars orbiting a tilted ring, leaving light trails ----------
  // The whole disc leans gently toward the mouse.
  const canvas = document.getElementById("galaxy");
  const ctx = canvas.getContext("2d");
  const isMobile = window.innerWidth < 700;
  const COUNT = isMobile ? 1600 : 4200;
  const BUCKETS = 6; // stars are grouped by brightness so we draw 6 paths per frame, not 4000
  let w, h, dpr, stars = [];

  // view = where the disc is now, target = where the mouse wants it (we ease between them)
  const view = { cx: 0.5, cy: 0.42, tilt: 0.36, rot: -0.16 };
  const target = { ...view };

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    w = canvas.width = Math.floor(window.innerWidth * dpr);
    h = canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + "px";
    canvas.style.height = window.innerHeight + "px";
  }

  // random number with a bell-curve shape (most values near 0)
  const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 2;

  function makeStars() {
    const ringR = Math.max(w, h) * 0.34;
    stars = Array.from({ length: COUNT }, () => {
      const inRing = Math.random() < 0.72;
      const r = inRing
        ? Math.max(20 * dpr, ringR + gauss() * ringR * 0.55)   // dense bright band
        : Math.random() * Math.max(w, h) * 0.9 + 30 * dpr;     // loose dust everywhere
      const bright = inRing ? 0.35 + Math.random() * 0.65 : 0.12 + Math.random() * 0.4;
      return {
        r,
        a: Math.random() * Math.PI * 2,
        // inner stars orbit faster, like a real galaxy
        speed: (0.0016 + Math.random() * 0.0012) * Math.sqrt(ringR / (r + 40 * dpr)),
        b: Math.min(BUCKETS - 1, Math.floor(bright * BUCKETS)),
        px: null, py: null,
      };
    });
  }

  function project(s) {
    const x = Math.cos(s.a) * s.r;
    const y = Math.sin(s.a) * s.r * view.tilt;
    const cos = Math.cos(view.rot), sin = Math.sin(view.rot);
    return [w * view.cx + x * cos - y * sin, h * view.cy + x * sin + y * cos];
  }

  window.addEventListener("pointermove", (e) => {
    const nx = e.clientX / window.innerWidth - 0.5;   // -0.5 → 0.5
    const ny = e.clientY / window.innerHeight - 0.5;
    target.cx = 0.5 + nx * 0.08;
    target.cy = 0.42 + ny * 0.06;
    target.rot = -0.16 + nx * 0.22;
    target.tilt = 0.36 - ny * 0.12;
  });

  let scrollFade = 1;
  window.addEventListener("scroll", () => {
    const haze = Math.min(1, Math.max(0, (window.scrollY - window.innerHeight * 0.3) / (window.innerHeight * 0.6)));
    document.body.style.setProperty("--bottom-haze", haze.toFixed(3));
    scrollFade = Math.max(0.3, 1 - window.scrollY / (window.innerHeight * 1.5));
  }, { passive: true });

  const paths = Array.from({ length: BUCKETS }, () => []);

  function frame() {
    // ease the disc toward where the mouse wants it
    for (const k in target) view[k] += (target[k] - view[k]) * 0.04;

    // fade old pixels instead of clearing them: this is what makes the trails
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "rgba(0, 0, 0, 0.055)";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "lighter";

    for (const p of paths) p.length = 0;
    for (const s of stars) {
      s.a += s.speed;
      const [x, y] = project(s);
      if (s.px !== null) paths[s.b].push(s.px, s.py, x, y);
      s.px = x; s.py = y;
    }

    ctx.lineCap = "round";
    for (let b = 0; b < BUCKETS; b++) {
      const pts = paths[b];
      if (!pts.length) continue;
      const alpha = (0.12 + (b / (BUCKETS - 1)) * 0.75) * scrollFade;
      ctx.strokeStyle = `rgba(232, 238, 255, ${alpha})`;
      ctx.lineWidth = (b === BUCKETS - 1 ? 1.3 : 0.85) * dpr;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 4) {
        ctx.moveTo(pts[i], pts[i + 1]);
        ctx.lineTo(pts[i + 2], pts[i + 3]);
      }
      ctx.stroke();
    }
    requestAnimationFrame(frame);
  }

  function drawStatic() {
    ctx.clearRect(0, 0, w, h);
    for (const s of stars) {
      const [x, y] = project(s);
      ctx.fillStyle = `rgba(232, 238, 255, ${0.15 + (s.b / BUCKETS) * 0.7})`;
      ctx.fillRect(x, y, dpr, dpr);
    }
  }

  resize();
  makeStars();
  window.addEventListener("resize", () => {
    resize(); makeStars();
    if (reduceMotion) drawStatic();
  });
  if (reduceMotion) drawStatic();
  else requestAnimationFrame(frame);
})();
