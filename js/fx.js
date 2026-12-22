// Κίνηση όπλου, κάμερας και σωματίδια. Μόνο εμφάνιση: η βολή κρίνεται αλλού, στην καθαρή εικόνα της κάμερας.

// Θέσεις ως μέρος του τετραγώνου του όπλου, που η πάνω αριστερή του γωνία είναι το στόχαστρο.
// kick: πόσο έρχεται προς τα πίσω. rise: πόσο σηκώνεται η κάννη (μοίρες). cam: πόσο τινάζεται η εικόνα.
// stiff, damp: πόσο γρήγορα επιστρέφει. Βαρύ όπλο με δυνατό φυσίγγι = μεγάλο και αργό τίναγμα.
const GUNS = {
  pistol: { muzzle: [0.262, 0.352], port: [0.42, 0.5], kick: 0.13, rise: 9, side: 1.6, cam: 0.9, stiff: 210, damp: 17, flash: 62, smoke: 2, shell: [15, 6, '#d9a441'], back: [0, 75] },
  rifle: { muzzle: [0.18, 0.262], port: [0.47, 0.42], kick: 0.055, rise: 1.7, side: 0.9, cam: 0.5, stiff: 380, damp: 22, flash: 70, smoke: 1, shell: [17, 5, '#cf9a3a'] },
  shotgun: { muzzle: [0.15, 0.211], port: [0.46, 0.44], kick: 0.24, rise: 13, side: 2.4, cam: 2.6, stiff: 95, damp: 12.5, flash: 120, smoke: 6, shell: [24, 10, '#b3261e'], action: [360, 600], back: [380, 570] },
  knife: { muzzle: [0, 0], port: [0, 0], kick: 0, rise: 0, side: 0, cam: 1.2, stiff: 190, damp: 15, flash: 0, smoke: 0 },
  claw: { muzzle: [0, 0], port: [0, 0], kick: 0, rise: 0, side: 0, cam: 1.9, stiff: 120, damp: 14, flash: 0, smoke: 0 },
  sniper: { muzzle: [0.142, 0.211], port: [0.62, 0.42], kick: 0.3, rise: 10, side: 1.4, cam: 3.4, stiff: 75, damp: 11.5, flash: 105, smoke: 5, shell: [30, 7, '#d9a441'], action: [560, 1080] },
};
const SIZE = 0.62; // πλευρά του τετραγώνου προς το ύψος της οθόνης παιχνιδιού

class Spring {
  constructor() { this.x = this.v = this.to = 0; }
  step(dt, k, c) { this.v += (-k * (this.x - this.to) - c * this.v) * dt; this.x += this.v * dt; }
  get still() { return Math.abs(this.x - this.to) < 0.0008 && Math.abs(this.v) < 0.004; }
}
const rand = (a, b) => a + Math.random() * (b - a);

export class Effects {
  #g; #s; #c; #parts = []; #timers = new Set(); #raf = 0; #last = 0; #gun = GUNS.pistol; #shake = 0; #soft;

  // stage, cam, scope, cross: στοιχεία της σελίδας. gun: κλιμακώνεται γύρω από το στόχαστρο. body: στρίβει γύρω από τη λαβή.
  constructor(els) {
    this.els = els;
    this.#c = els.canvas.getContext('2d');
    this.#soft = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.3 : 1;
    this.#s = Object.fromEntries(['z', 'pitch', 'roll', 'x', 'y', 'camY', 'camX', 'camR', 'bloom'].map((k) => [k, new Spring()]));
  }

  // Τι νιώθει το όπλο αυτή τη στιγμή, για τα ζωντανά 3D όπλα.
  get pose() { const s = this.#s; return { x: s.x.x, y: s.y.x, z: s.z.x, pitch: s.pitch.x, roll: s.roll.x }; }
  get #live() { return this.arsenal?.ready ? this.arsenal : null; }

  #size() {
    const { clientWidth: w, clientHeight: h } = this.els.stage, dpr = Math.min(2, devicePixelRatio || 1), c = this.els.canvas;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    this.#c.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.#g = { w, h, cx: w / 2, cy: h / 2, u: h * SIZE };
  }
  #at(which) { const p = this.#live?.spot(which); return p ? { x: this.#g.cx + p.x, y: this.#g.cy + p.y } : this.#spot(this.#gun[which]); }
  #spot([x, y]) { return { x: this.#g.cx + x * this.#g.u, y: this.#g.cy + y * this.#g.u }; }
  #after(ms, fn) { const t = setTimeout(() => { this.#timers.delete(t); fn(); this.#wake(); }, ms); this.#timers.add(t); }
  #wake() { if (!this.#raf) { this.#last = performance.now(); this.#raf = requestAnimationFrame((t) => this.#tick(t)); } }
  #aim(to) { for (const [k, v] of Object.entries(to)) this.#s[k].to = v; this.#wake(); }
  #punch(by) { for (const [k, v] of Object.entries(by)) this.#s[k].v += v * this.#soft; this.#wake(); }
  #slide(open) { this.els.gun.classList.toggle('open', open); }

  // Σταματά ό,τι τρέχει: αλλαγή όπλου, θάνατος, νέος γύρος.
  reset() {
    for (const t of this.#timers) clearTimeout(t);
    this.#timers.clear();
    this.#slide(false);
    this.#aim({ z: 0, pitch: 0, roll: 0, x: 0, y: 0 });
  }

  equip(name) {
    this.reset();
    this.#gun = GUNS[name];
    if (this.arsenal && name !== 'claw') this.arsenal.equip(name);
    if (this.#live) return;
    Object.assign(this.#s.y, { x: 0.55, v: 0 }); // το όπλο ανεβαίνει από κάτω
    Object.assign(this.#s.roll, { x: 14, v: 0 });
    this.#wake();
  }

  shot(scoped, cooldown) {
    const p = this.#gun, live = this.#live, f = Math.sqrt(p.stiff) * (live ? 0.62 : 1);
    if (p === GUNS.claw) return this.#slash();
    if (p === GUNS.knife) return this.#stab(); // αρχική ταχύτητα ώστε η κορυφή να είναι περίπου η τιμή του πίνακα
    this.#size();
    live?.fire(cooldown);
    this.#punch({
      z: p.kick * f * 1.9, pitch: p.rise * f * 1.9, roll: rand(-1, 1) * p.side * f, x: rand(-0.4, 1) * p.kick * 0.12 * f,
      camY: p.cam * 26, camX: rand(-1, 1) * p.cam * 11, camR: rand(-1, 1) * p.cam * 3.2, bloom: 2.2 + p.cam * 2.4,
    });
    if (!scoped) {
      const m = this.#at('muzzle');
      this.#parts.push({ t: 'flash', ...m, size: p.flash * rand(0.85, 1.2), turn: rand(0, 6.3), life: 0.11, age: 0 });
      this.#parts.push({ t: 'tracer', ...m, life: 0.09, age: 0 });
      for (let i = 0; i < p.smoke; i++) this.#parts.push({ t: 'smoke', x: m.x + rand(-6, 6), y: m.y + rand(-6, 6), vx: rand(-24, 10), vy: rand(-46, -14), size: rand(9, 18) * (0.7 + p.cam * 0.3), life: rand(0.6, 1.3), age: -rand(0, 0.08) });
      this.els.gun.animate([{ filter: 'brightness(2.1) saturate(1.2)' }, { filter: 'none' }], 90);
    }
    if (live) { this.#after(p.action ? p.action[0] + 90 : 25, () => this.#eject()); return; }
    if (p.back) { this.#after(p.back[0], () => this.#slide(true)); this.#after(p.back[1], () => this.#slide(false)); }
    if (p.action) { // τρόμπα ή κλείστρο: το όπλο γέρνει, πετάει τον κάλυκα και επιστρέφει
      const [from, to] = p.action;
      this.#after(from, () => { this.#aim({ y: 0.05, roll: -7, x: 0.02 }); this.#punch({ z: 1.1 }); });
      this.#after((from + to) / 2, () => this.#eject());
      this.#after(to, () => { this.#aim({ y: 0, roll: 0, x: 0 }); this.#punch({ z: -1.3, pitch: -16 }); });
    } else this.#after(25, () => this.#eject());
  }

  // Τραβιέται λίγο πίσω, εκτινάσσεται προς το στόχαστρο (μικραίνει γύρω του) και γυρίζει στο χέρι.
  #stab() {
    this.#size();
    if (this.#live) {
      this.#live.fire();
      this.#after(90, () => { this.#punch({ camY: -26, camX: rand(-10, 10), camR: rand(-2.5, 2.5) }); this.#parts.push({ t: 'swipe', life: 0.2, age: 0 }); });
      return;
    }
    this.#aim({ z: 0.1, roll: 8 });
    this.#after(55, () => {
      this.#slide(true);
      this.#aim({ z: -0.14, x: -0.02, y: -0.02, roll: -6 });
      this.#punch({ z: -1.1, camY: -26, camX: rand(-10, 10), camR: rand(-2.5, 2.5) });
      this.#parts.push({ t: 'swipe', life: 0.2, age: 0 });
    });
    this.#after(215, () => { this.#slide(false); this.#aim({ z: 0, x: 0, y: 0, roll: 0 }); this.#punch({ z: 1.2, camY: 9 }); });
  }

  #slash() {
    this.#size();
    const flip = Math.random() < 0.5 ? -1 : 1;
    this.#punch({ camX: 40 * flip, camY: 24, camR: 5 * flip });
    for (let i = 0; i < 4; i++) this.#parts.push({ t: 'slash', flip, off: (i - 1.5) * 0.085, life: 0.34, age: -i * 0.012 });
  }

  #eject() {
    if (this.els.stage.closest('.scoped')) return;
    const [w, h, color] = this.#gun.shell, p = this.#at('port');
    this.#parts.push({ t: 'shell', ...p, w, h, color, vx: rand(120, 250), vy: rand(-330, -220), a: rand(0, 6), va: rand(9, 24), life: 1.1, age: 0 });
  }

  reload(ms, clicks) {
    if (this.#live) { this.#live.reload(ms); return; }
    this.#aim({ y: 0.3, roll: 16, pitch: -5 });
    for (const c of clicks) this.#after(c, () => this.#punch({ y: rand(-1.7, -1.1), roll: rand(-40, 40) }));
    this.#after(ms - 260, () => this.#aim({ y: 0, roll: 0, pitch: 0 }));
  }

  // Κατεβάζει το όπλο, τραβάει την περόνη, πετάει. Το σώμα γέρνει μπροστά με τη ρίψη.
  throwGrenade(back) {
    this.reset();
    this.#size();
    if (this.#live) {
      this.#live.throwGrenade(back);
      Object.assign(this.#s.y, { x: 1.1, v: 0 }); Object.assign(this.#s.roll, { x: -22, v: 0 }); // σηκώνεται από κάτω
      this.#after(180, () => this.#punch({ camX: 7, camR: 1.4 }));
      this.#after(400, () => this.#punch({ camY: 14, camX: -9, camR: -2.4 }));
      this.#after(540, () => this.#punch({ camY: -62, camX: 14, camR: 5 }));
      return;
    }
    const { h } = this.#g, img = this.els.grenade;
    this.#aim({ y: 0.9, roll: 20 });
    img.animate([
      { opacity: 1, transform: 'translate(40%, 90%) rotate(18deg) scale(1.25)' },
      { opacity: 1, transform: 'translate(8%, -6%) rotate(-6deg) scale(1.35)', offset: 0.2, easing: 'ease-out' },
      { opacity: 1, transform: 'translate(12%, -4%) rotate(-12deg) scale(1.35)', offset: 0.3 },
      { opacity: 1, transform: 'translate(34%, 22%) rotate(26deg) scale(1.5)', offset: 0.42, easing: 'cubic-bezier(.2,.7,.4,1)' },
      { opacity: 1, transform: `translate(6%, ${-h * 0.5}px) rotate(-420deg) scale(.42)`, offset: 0.72, easing: 'cubic-bezier(.5,0,.9,.6)' },
      { opacity: 1, transform: `translate(0, ${-h * 0.25}px) rotate(-760deg) scale(.17)`, offset: 0.95 },
      { opacity: 0, transform: `translate(0, ${-h * 0.25}px) rotate(-780deg) scale(.15)` }], 1250);
    this.#after(250, () => this.#punch({ camX: 7, camR: 1.4 }));                 // τραβάει την περόνη
    this.#after(430, () => this.#punch({ camY: 16, camX: -9, camR: -2.4 }));      // φέρνει το χέρι πίσω
    this.#after(560, () => this.#punch({ camY: -62, camX: 14, camR: 5 }));        // και πετάει
    this.#after(860, () => this.#aim({ y: 0, roll: 0 }));
  }

  // near: 1 όταν είναι δική μου ή με πέτυχε, μικρότερο όταν ακούγεται από αλλού.
  explosion(near, visible) {
    this.#size();
    this.#shake = Math.max(this.#shake, near * this.#soft);
    this.#punch({ camY: 95 * near, camR: rand(-9, 9) * near, z: -1.4 * near, y: 1.2 * near });
    if (visible) {
      const { cx, h } = this.#g, y = this.#g.cy + h * 0.1, k = h / 560;
      this.#parts.push({ t: 'burst', x: cx, y, size: 230 * k, life: 0.5, age: 0 });
      for (let i = 0; i < 16; i++) this.#parts.push({ t: 'fire', x: cx + rand(-20, 20), y: y + rand(-16, 16), vx: rand(-190, 190) * k, vy: rand(-250, 60) * k, size: rand(30, 74) * k, life: rand(0.35, 0.8), age: -rand(0, 0.06) });
      for (let i = 0; i < 26; i++) { const a = rand(-3.3, 0.2), v = rand(260, 760) * k; this.#parts.push({ t: 'spark', x: cx, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.4, 1), age: 0 }); }
      for (let i = 0; i < 12; i++) this.#parts.push({ t: 'smoke', dark: true, x: cx + rand(-46, 46), y: y + rand(-26, 26), vx: rand(-50, 50), vy: rand(-90, -20), size: rand(36, 80) * k, life: rand(1.2, 2.4), age: -rand(0.05, 0.3) });
    }
    this.#wake();
  }

  // Μικρότερη έκρηξη σε σημείο της οθόνης (από το κέντρο), π.χ. drone που πέφτει.
  blast(x, y, size) {
    this.#size();
    const X = this.#g.cx + x, Y = this.#g.cy + y, k = Math.max(0.35, size / 150);
    this.#shake = Math.max(this.#shake, 0.25 * Math.min(1, k));
    this.#parts.push({ t: 'burst', x: X, y: Y, size: 105 * k, life: 0.38, age: 0 });
    for (let i = 0; i < 9; i++) this.#parts.push({ t: 'fire', x: X, y: Y, vx: rand(-130, 130) * k, vy: rand(-150, 60) * k, size: rand(16, 36) * k, life: rand(0.3, 0.6), age: 0 });
    for (let i = 0; i < 16; i++) { const a = rand(0, 6.3), v = rand(120, 420) * k; this.#parts.push({ t: 'spark', x: X, y: Y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.35, 0.8), age: 0 }); }
    for (let i = 0; i < 6; i++) this.#parts.push({ t: 'smoke', dark: true, x: X + rand(-16, 16) * k, y: Y, vx: rand(-30, 30), vy: rand(-60, -10), size: rand(18, 38) * k, life: rand(0.8, 1.5), age: -rand(0, 0.2) });
    this.#wake();
  }

  hurt(dmg) {
    const k = Math.min(1, 0.35 + dmg / 70);
    this.#punch({ camX: (Math.random() < 0.5 ? -1 : 1) * 46 * k, camY: -20 * k, camR: rand(-7, 7) * k, y: 0.9 * k, roll: rand(-60, 60) * k });
  }

  #tick(now) {
    this.#raf = 0;
    const dt = Math.min(0.034, (now - this.#last) / 1000), s = this.#s, p = this.#gun;
    this.#last = now;
    for (let i = 0; i < 4; i++) { // μικρά βήματα, να μένει σταθερό και σε αργό κινητό
      for (const k of ['z', 'pitch', 'roll']) s[k].step(dt / 4, p.stiff, p.damp);
      for (const k of ['x', 'y']) s[k].step(dt / 4, 170, 21);
      for (const k of ['camY', 'camX', 'camR']) s[k].step(dt / 4, 190, 15);
      s.bloom.step(dt / 4, 160, 20);
    }
    this.#shake = Math.max(0, this.#shake - dt * 1.25);
    const q = this.#shake ** 2, jx = rand(-20, 20) * q, jy = rand(-20, 20) * q;
    this.els.gun.style.transform = `translate(${(s.x.x * 100 + jx * 0.4).toFixed(2)}%, ${(s.y.x * 100 + jy * 0.4).toFixed(2)}%) scale(${(1 + s.z.x).toFixed(4)})`;
    this.els.body.style.transform = `rotate(${(s.pitch.x + s.roll.x * 0.4).toFixed(3)}deg) skewX(${(s.roll.x * 0.35).toFixed(3)}deg)`;
    const cx = s.camX.x * 3 + jx, cy = s.camY.x * 3 + jy, cr = s.camR.x + rand(-1.6, 1.6) * q;
    const busy = Math.abs(cx) + Math.abs(cy) + Math.abs(cr) > 0.05;
    this.els.cam.style.transform = busy ? `translate(${cx.toFixed(2)}px, ${cy.toFixed(2)}px) rotate(${cr.toFixed(3)}deg) scale(${(1 + Math.min(0.09, (Math.abs(cx) + Math.abs(cy)) / 320 + Math.abs(cr) / 60)).toFixed(4)})` : '';
    for (const el of this.els.world ?? []) el.style.transform = this.els.cam.style.transform; // ό,τι είναι καρφωμένο στον χώρο κουνιέται μαζί με την εικόνα
    this.els.scope.style.translate = busy ? `${(-cx * 0.9).toFixed(2)}px ${(-cy * 1.5).toFixed(2)}px` : '';
    this.els.cross.style.scale = Math.abs(s.bloom.x) > 0.004 ? (1 + Math.max(0, s.bloom.x) * 2.2).toFixed(3) : '';
    this.#draw(dt);
    if (this.#parts.length || this.#shake > 0 || Object.values(s).some((k) => !k.still)) this.#raf = requestAnimationFrame((t) => this.#tick(t));
  }

  #draw(dt) {
    if (!this.#g) return;
    const c = this.#c, { w, h, cx, cy } = this.#g;
    c.clearRect(0, 0, w, h);
    this.#parts = this.#parts.filter((o) => (o.age += dt) < o.life);
    for (const o of this.#parts) {
      if (o.age < 0) continue;
      const k = o.age / o.life;
      if (o.vx !== undefined) {
        if (o.t === 'shell' || o.t === 'spark') o.vy += 1150 * dt;
        else { o.vx *= 1 - 1.8 * dt; o.vy *= 1 - 1.4 * dt; }
        o.x += o.vx * dt; o.y += o.vy * dt;
      }
      c.save();
      if (o.t === 'flash') {
        c.globalCompositeOperation = 'lighter';
        c.translate(o.x, o.y); c.rotate(o.turn);
        const r = o.size * (0.7 + k * 0.5);
        blob(c, 0, 0, r * 1.5, `rgba(255,150,50,${0.55 * (1 - k)})`);
        c.fillStyle = `rgba(255,205,110,${0.95 * (1 - k)})`;
        c.beginPath();
        for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, d = i % 2 ? r * 0.2 : r * (0.55 + 0.45 * Math.abs(Math.sin(i * 2.3))); c.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
        c.fill();
        blob(c, 0, 0, r * 0.55, `rgba(255,255,240,${1 - k * 0.6})`);
      } else if (o.t === 'swipe') {
        // Λευκό ίχνος λεπίδας από κάτω δεξιά προς το στόχαστρο.
        const r = h * 0.42, a = 0.5 + k * 0.5;
        c.globalCompositeOperation = 'lighter';
        for (const [half, alpha] of [[0.05, 0.16], [0.018, 0.5]]) {
          c.fillStyle = `rgba(225,238,255,${alpha * (1 - k)})`; c.beginPath();
          for (const side of [1, -1]) for (let i = 0; i <= 12; i++) { const q = side > 0 ? i / 12 : 1 - i / 12, d = r * (1 - q * a) + 6, t = 0.86 + side * half * Math.sin(q * Math.PI) - q * 0.16; c.lineTo(cx + Math.cos(t) * d, cy + Math.sin(t) * d); }
          c.fill();
        }
      } else if (o.t === 'slash') {
        // Σκίσιμο που στενεύει στις άκρες: σκούρο βάθος, κόκκινο χείλος, φωτεινή ακμή.
        const s = Math.min(w, h), p = Math.min(1, k * 3), n = 16, from = Math.max(0, k * 1.5 - 0.7);
        const at = (q, side) => {
          const x = 0.34 - q * 0.62 + o.off * 1.5 - Math.sin(q * Math.PI) * 0.07, y = -0.36 + q * 0.74 + o.off * 0.35, t = Math.sin(Math.PI * Math.min(1, Math.max(0, (q - from) / (p - from || 1)))) ** 0.7 * side;
          return [cx + o.flip * (x + t * 0.75) * s, cy + (y + t * 0.6) * s];
        };
        for (const [half, color] of [[0.019, `rgba(40,0,0,${0.85 * (1 - k)})`], [0.011, `rgba(205,22,14,${1 - k})`], [0.0035, `rgba(255,214,190,${1 - k * 0.8})`]]) {
          c.fillStyle = color; c.beginPath();
          for (let i = 0; i <= n; i++) c.lineTo(...at(from + ((p - from) * i) / n, half));
          for (let i = n; i >= 0; i--) c.lineTo(...at(from + ((p - from) * i) / n, -half));
          c.fill();
        }
      } else if (o.t === 'tracer') {
        c.globalCompositeOperation = 'lighter';
        const g = c.createLinearGradient(o.x, o.y, cx, cy);
        g.addColorStop(0, 'rgba(255,190,90,0)'); g.addColorStop(1, `rgba(255,235,180,${0.85 * (1 - k)})`);
        c.strokeStyle = g; c.lineWidth = 2.2; c.beginPath(); c.moveTo(o.x + (cx - o.x) * k, o.y + (cy - o.y) * k); c.lineTo(cx, cy); c.stroke();
      } else if (o.t === 'smoke') {
        const a = (o.dark ? 0.5 : 0.26) * Math.sin(Math.PI * Math.min(1, k * 1.15 + 0.08)), g = o.dark ? 62 : 205;
        blob(c, o.x, o.y, o.size * (1 + k * 2.1), `rgba(${g},${g - 4},${g - 8},${Math.max(0, a).toFixed(3)})`);
      } else if (o.t === 'shell') {
        c.globalAlpha = Math.min(1, (1 - k) * 5);
        c.translate(o.x, o.y); c.rotate((o.a += o.va * dt));
        const g = c.createLinearGradient(0, -o.h / 2, 0, o.h / 2);
        g.addColorStop(0, '#fff3cf'); g.addColorStop(0.35, o.color); g.addColorStop(1, '#3a2408');
        c.fillStyle = g; c.beginPath(); c.roundRect(-o.w / 2, -o.h / 2, o.w, o.h, o.h * 0.28); c.fill();
        c.fillStyle = '#e8bf6a'; c.fillRect(-o.w / 2, -o.h / 2, o.w * 0.2, o.h);
      } else if (o.t === 'burst') {
        c.globalCompositeOperation = 'lighter';
        blob(c, o.x, o.y, o.size * (0.5 + k * 1.4), `rgba(255,${Math.round(235 - 120 * k)},${Math.round(180 - 150 * k)},${(1 - k) ** 1.4})`);
      } else if (o.t === 'fire') {
        c.globalCompositeOperation = 'lighter';
        blob(c, o.x, o.y, o.size * (0.6 + k), `rgba(255,${Math.round(190 - 150 * k)},${Math.round(70 - 60 * k)},${0.8 * (1 - k)})`);
      } else if (o.t === 'spark') {
        c.globalCompositeOperation = 'lighter';
        c.strokeStyle = `rgba(255,${Math.round(220 - 110 * k)},120,${1 - k})`; c.lineWidth = 2.4;
        c.beginPath(); c.moveTo(o.x, o.y); c.lineTo(o.x - o.vx * 0.03, o.y - o.vy * 0.03); c.stroke();
      }
      c.restore();
    }
  }
}

function blob(c, x, y, r, color) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
}
