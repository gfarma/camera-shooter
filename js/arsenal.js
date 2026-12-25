// Ζωντανά 3D όπλα με χέρια. Αν η συσκευή δεν τα σηκώνει, το παιχνίδι συνεχίζει με τις έτοιμες εικόνες.
const FPS = 30, DEG = Math.PI / 180;

// eye: θέση ματιού στις μονάδες του μοντέλου, με την κάννη παράλληλη στο βλέμμα, άρα η προοπτική της οδηγεί στο στόχαστρο.
// Καρέ των κινήσεων όπως τα έφτιαξε ο δημιουργός τους.
const GUNS = {
  pistol: { unit: 0.0088, eye: [4.6, 21.6, -19], muzzle: [0, 14.8, 43], port: [-1.4, 15.8, 22], fire: [0, 9], reload: [[9, 64]], hide: [131, 142], draw: [146, 177], idle: [179, 204], melee: [205, 224] },
  rifle: { unit: 0.385, eye: [0.135, 0.56, -0.88], muzzle: [0, 0.335, 1.39], port: [-0.05, 0.33, 0.3], fire: [0, 9], reload: [[9, 68]], hide: [135, 143], draw: [148, 178], idle: [179, 204], melee: [205, 222] },
  shotgun: { unit: 0.0088, eye: [4.6, 24, -15], muzzle: [0, 15.4, 83], port: [-2.4, 13, 20], fire: [0, 34], reload: [[35, 46], [46, 73], [46, 73], [46, 73], [73, 88]], hide: [89, 97], draw: [106, 128], idle: [130, 158], melee: [160, 180] },
  sniper: { unit: 0.0088, eye: [5, 25.4, -20], muzzle: [0, 11.4, 107], port: [-3, 11.4, 16], fire: [0, 48], reload: [[49, 97]], hide: [98, 106], draw: [116, 150], idle: [152, 178], melee: [181, 200] },
};
const HELD = { // μαχαίρι και χειροβομβίδα στο ίδιο χέρι που κρατά το πιστόλι
  knife: { size: 0.305, at: [0, 7.4, 11.4], turn: [-40, 6, 0], roll: 62, grip: 0.3 },
  grenade: { size: 0.092, at: [0.4, 14.6, 17], turn: [0, -40, 0], grip: 0 },
};

export class Arsenal {
  #T; #gl; #scene; #cam; #rig; #guns = {}; #held = {}; #now = null; #seq = []; #at = 0; #raf = 0; #last = 0; #sway = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 };
  #flying = null; #lamp; #sky; #env = null; #pmrem; #lightAt = 0; #probe; #ratio; #slow = 0; #next = null; #v; #rim; #spark; #flash = 0; #odd = false;

  constructor({ canvas, stage, video, pose }) { Object.assign(this, { canvas, stage, video, pose, ready: false, hidden: false, light: 0.5 }); } // light: πόσο φωτεινός είναι ο χώρος, 0 έως 1

  async load() {
    const T = (this.#T = await import('../vendor/three.min.mjs'));
    this.#gl = new T.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    Object.assign(this.#gl, { toneMapping: T.ACESFilmicToneMapping, toneMappingExposure: 1.25 });
    this.#gl.shadowMap.enabled = true; this.#gl.shadowMap.autoUpdate = false; // τα χέρια και τα εξαρτήματα ρίχνουν σκιά πάνω στο όπλο
    this.#gl.setClearColor(0, 0);
    this.#ratio = Math.min(1.75, devicePixelRatio || 1);
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ready = false; this.onlost?.(); });
    this.#scene = new T.Scene();
    this.#cam = new T.PerspectiveCamera(41.8, 1, 0.01, 30);
    this.#rig = new T.Group();
    this.#lamp = new T.DirectionalLight(0xfff2e0, 2.6); this.#lamp.position.set(-0.7, 1.6, 0.5);
    const sh = this.#lamp.shadow, eye = sh.camera; this.#lamp.castShadow = true; this.#lamp.target.position.set(0.1, -0.2, -0.55); sh.mapSize.set(1024, 1024); sh.bias = -0.0006; sh.normalBias = 0.004; sh.radius = 3; Object.assign(eye, { left: -0.75, right: 0.75, top: 0.75, bottom: -0.75, near: 0.2, far: 3.2 });
    this.#sky = new T.HemisphereLight(0xdfe9ff, 0x4a4438, 0.7);
    this.#rim = new T.DirectionalLight(0xcfe2ff, 2.2); this.#rim.position.set(1.4, 0.7, -1.2);
    this.#spark = new T.PointLight(0xffb35a, 0, 3, 1.6);
    this.#scene.add(this.#rig, this.#lamp, this.#lamp.target, this.#rim, this.#spark, this.#sky);
    this.#pmrem = new T.PMREMGenerator(this.#gl);
    this.#probe = Object.assign(document.createElement('canvas'), { width: 128, height: 64 });
    this.#v = new T.Vector3();
    const loader = new T.GLTFLoader(), get = (n) => loader.loadAsync(new URL(`../models/${n}.glb`, import.meta.url).href);
    const [pistol, rifle, shotgun, sniper, knife, grenade] = await Promise.all(['pistol', 'rifle', 'shotgun', 'sniper', 'knife', 'grenade'].map(get));
    let sleeves = null;
    pistol.scene.traverse((o) => { if (o.isMesh && o.material.name === 'arms') sleeves = o.material; });
    for (const [name, gltf] of Object.entries({ pistol, rifle, shotgun, sniper })) this.#prepare(name, gltf, sleeves);
    this.#hold('knife', knife.scene); this.#hold('grenade', grenade.scene);
    this.relight(true);
    for (const g of Object.values(this.#guns)) { g.root.visible = true; this.#resize(); this.#gl.shadowMap.needsUpdate = true; this.#gl.compile(this.#scene, this.#cam); this.#gl.render(this.#scene, this.#cam); g.root.visible = false; } // χωρίς κόλλημα στην πρώτη αλλαγή όπλου
    this.ready = true;
  }

  #prepare(name, gltf, sleeves) {
    const T = this.#T, spec = GUNS[name], root = new T.Group(), model = gltf.scene;
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false; o.castShadow = o.receiveShadow = true;
      if (o.material.name === 'arms') o.material = sleeves;
      if (o.material.name === 'lens' && !o.material.map) o.material = new T.MeshStandardMaterial({ color: 0x1a2a3a, metalness: 0.9, roughness: 0.08, transparent: true, opacity: 0.55 });
    });
    const mixer = new T.AnimationMixer(model), action = mixer.clipAction(gltf.animations[0]);
    action.play(); mixer.setTime(spec.idle[0] / FPS);
    // Το μοντέλο κοιτάει στο +z, η κάμερα στο -z. Το μάτι έρχεται στην αρχή των αξόνων.
    const shift = new T.Group(); shift.position.set(...spec.eye.map((v) => -v)); shift.add(model);
    root.rotation.y = Math.PI; root.scale.setScalar(spec.unit); root.add(shift); root.visible = false;
    this.#rig.add(root); root.updateWorldMatrix(true, true);
    let base = model; model.traverse((o) => { if (o.name === 'base') base = o; });
    const mark = (p) => { const m = new T.Object3D(); m.position.set(...p); shift.add(m); m.updateWorldMatrix(true, false); base.attach(m); return m; };
    const metal = []; model.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) metal.push(o); });
    this.#guns[name] = { name, spec, root, mixer, base, metal, muzzle: mark(spec.muzzle), port: mark(spec.port) };
  }

  #hold(name, object) {
    const T = this.#T, spec = HELD[name], g = this.#guns.pistol, box = new T.Box3().setFromObject(object), size = box.getSize(new T.Vector3()), c = box.getCenter(new T.Vector3());
    const long = Math.max(size.x, size.y, size.z), k = spec.size / g.spec.unit / long, inner = new T.Group(), outer = new T.Group();
    object.position.sub(c); object.position.z += name === 'knife' ? long * spec.grip : 0; // η λαβή στη χούφτα
    object.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    inner.add(object); inner.scale.setScalar(k); inner.rotation.z = (spec.roll ?? 0) * DEG;
    outer.add(inner); outer.position.set(...spec.at); outer.rotation.set(...spec.turn.map((d) => d * DEG)); outer.visible = false;
    g.root.children[0].add(outer); outer.updateWorldMatrix(true, true); g.base.attach(outer);
    this.#held[name] = outer;
  }

  // ---------- Κινήσεις ----------
  #play(list, now = performance.now()) { this.#seq = list; this.#at = now; }
  #show(name) {
    const own = GUNS[name] ? name : 'pistol';
    for (const g of Object.values(this.#guns)) g.root.visible = g.name === own;
    for (const m of this.#guns.pistol.metal) m.visible = name === 'pistol';
    for (const [n, o] of Object.entries(this.#held)) o.visible = n === name;
    this.#now = this.#guns[own]; this.name = name;
  }
  equip(name) {
    if (!this.ready || !(GUNS[name] || HELD[name])) { this.#next = name; return; }
    const draw = () => { this.#show(name); const d = this.#now.spec.draw; this.#play([{ from: d[0], to: d[1], ms: 520 }]); };
    if (this.#now && this.#raf && this.name !== name) { const h = this.#now.spec.hide; this.#play([{ from: h[0], to: h[1], ms: 130, then: draw }]); } else draw();
  }
  fire(ms) {
    if (!this.#now) return;
    const s = this.#now.spec;
    if (!HELD[this.name]) this.#flash = 1;
    if (HELD[this.name]) this.#play([{ from: s.melee[0], to: s.melee[1], ms: 420 }]);
    else this.#play([{ from: s.fire[0], to: s.fire[1], ms: Math.min(ms ?? 1e4, ((s.fire[1] - s.fire[0]) / FPS) * 1000) }]);
  }
  reload(ms) {
    if (!this.#now || HELD[this.name]) return;
    const parts = this.#now.spec.reload, total = parts.reduce((t, [a, b]) => t + b - a, 0);
    this.#play(parts.map(([from, to]) => ({ from, to, ms: (ms * (to - from)) / total })));
  }
  // Αφήνει το όπλο, σηκώνει τη χειροβομβίδα, την πετάει και ξαναπιάνει το όπλο.
  throwGrenade(back) {
    if (!this.ready) return;
    const p = GUNS.pistol;
    this.#show('grenade');
    this.#play([{ from: p.idle[0], to: p.idle[0] + 2, ms: 380 }, { from: p.melee[0], to: p.melee[0] + 8, ms: 150, then: () => this.#release() }, { from: p.melee[0] + 8, to: p.melee[1] - 4, ms: 220, then: () => { this.name = null; this.equip(back()); } }], performance.now());
  }
  #release() {
    const o = this.#held.grenade, T = this.#T, fly = new T.Group(), copy = o.clone(true);
    o.updateWorldMatrix(true, true); o.matrixWorld.decompose(fly.position, fly.quaternion, fly.scale);
    copy.position.set(0, 0, 0); copy.rotation.set(0, 0, 0); copy.scale.setScalar(1); copy.visible = true; fly.add(copy);
    this.#scene.add(fly); o.visible = false;
    this.#flying = { fly, from: fly.position.clone(), age: 0 };
  }

  // Σημείο του όπλου σε pixel από το κέντρο της οθόνης παιχνιδιού.
  spot(which) {
    if (!this.#now) return null;
    const v = this.#now[which].getWorldPosition(this.#v).project(this.#cam);
    return { x: (v.x * this.stage.clientWidth) / 2, y: (-v.y * this.stage.clientHeight) / 2 };
  }
  // Στροφή του κινητού σε μοίρες το δευτερόλεπτο: το όπλο έχει βάρος και ακολουθεί με μικρή καθυστέρηση.
  turn(x, y) { const s = this.#sway, m = (v) => Math.max(-1, Math.min(1, v / 160)); s.tx = m(x); s.ty = m(y); }

  // Φως και αντανακλάσεις από αυτό που βλέπει η κάμερα εκείνη τη στιγμή.
  relight(force) {
    const now = performance.now();
    if (!force && now - this.#lightAt < 3000) return;
    this.#lightAt = now;
    const T = this.#T, x = this.#probe.getContext('2d', { willReadFrequently: true }), v = this.video;
    x.fillStyle = '#8f9499'; x.fillRect(0, 0, 128, 64);
    if (v.videoWidth) { x.drawImage(v, 32, 0, 64, 64); x.save(); x.scale(-1, 1); x.globalAlpha = 0.85; x.drawImage(v, -32, 0, 64, 64); x.drawImage(v, -160, 0, 64, 64); x.restore(); }
    const d = x.getImageData(0, 0, 128, 64).data, top = [0, 0, 0], all = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) { all[c] += d[i + c]; if (i < d.length / 3) top[c] += d[i + c]; }
    const n = d.length / 4, mean = (all[0] + all[1] + all[2]) / 3 / n / 255, peak = Math.max(...top, 1);
    this.light = mean;
    this.#lamp.color.setRGB(...top.map((c) => 0.55 + (0.45 * c) / peak));
    this.#lamp.intensity = 1.7 + 3.4 * mean; this.#rim.intensity = 0.9 + 2.4 * mean; this.#sky.intensity = 0.22 + 0.55 * mean;
    const tex = new T.CanvasTexture(this.#probe); tex.mapping = T.EquirectangularReflectionMapping; tex.colorSpace = T.SRGBColorSpace;
    const old = this.#env; this.#env = this.#pmrem.fromEquirectangular(tex);
    this.#scene.environment = this.#env.texture; this.#scene.environmentIntensity = 0.62 + 0.42 * mean;
    tex.dispose(); old?.dispose();
  }

  // ---------- Βρόχος ----------
  start() { if (this.ready && !this.#raf) { if (this.#next) { const n = this.#next; this.#next = null; this.equip(n); } this.#last = performance.now(); this.#raf = requestAnimationFrame((t) => this.#tick(t)); } }
  stop() { cancelAnimationFrame(this.#raf); this.#raf = 0; }

  #resize() {
    const { clientWidth: w, clientHeight: h } = this.stage;
    if (!w || !h) return;
    const r = this.#ratio;
    if (this.canvas.width !== Math.floor(w * r) || this.canvas.height !== Math.floor(h * r)) { this.#gl.setPixelRatio(r); this.#gl.setSize(w, h, false); this.#cam.aspect = w / h; this.#cam.updateProjectionMatrix(); }
  }

  #frame(now) { // σε ποιο καρέ της κίνησης βρισκόμαστε
    while (this.#seq.length) {
      const s = this.#seq[0], k = (now - this.#at) / s.ms;
      if (k < 1) return s.from + (s.to - s.from) * k;
      this.#at += s.ms; this.#seq.shift();
      const rest = this.#seq; s.then?.();
      if (this.#seq !== rest) continue;
    }
    const [a, b] = this.#now.spec.idle, len = b - a, t = ((now / 1000) * 11) % (2 * len); // αργή αναπνοή, μπρος πίσω
    return a + (t > len ? 2 * len - t : t);
  }

  #tick(now) {
    this.#raf = requestAnimationFrame((t) => this.#tick(t));
    if (now - this.#last < 10.5) return; // οθόνες 120 Hz: τα μισά καρέ φτάνουν
    const gap = now - this.#last, dt = Math.min(0.05, gap / 1000);
    this.#last = now;
    if (!this.#now || !this.ready) return;
    // Αν δεν προλαβαίνει, σβήνει πρώτα τις σκιές και μετά χαμηλώνει λίγο την ανάλυση των όπλων αντί να κολλάει.
    if (gap > 26 && gap < 200) { if (++this.#slow > 40 && this.#lamp.castShadow) { this.#lamp.castShadow = false; this.#slow = 0; } else if (this.#slow > 40 && this.#ratio > 0.8) { this.#ratio = Math.max(0.8, this.#ratio - 0.3); this.#slow = 0; } } else this.#slow = Math.max(0, this.#slow - 0.5);
    this.canvas.style.visibility = this.hidden ? 'hidden' : 'visible';
    const f = this.#frame(performance.now()), g = this.#now;
    if (this.hidden && !this.#flying) return;
    this.#resize();
    g.mixer.setTime(f / FPS);
    const p = this.pose(), s = this.#sway;
    for (const [q, v, t] of [['x', 'vx', 'tx'], ['y', 'vy', 'ty']]) { s[v] += (-95 * (s[q] - s[t]) - 13 * s[v]) * dt; s[q] += s[v] * dt; s[t] *= 1 - Math.min(1, dt * 9); }
    const r = this.#rig;
    r.position.set(p.x * 0.09 - s.x * 0.022, -p.y * 0.26 + s.y * 0.014, p.z * 0.17);
    r.rotation.set(p.pitch * DEG * 0.55 + s.y * 0.05, -s.x * 0.07, -p.roll * DEG * 0.9 + s.x * 0.09);
    if (this.#flying) this.#fly(dt);
    this.#flash = Math.max(0, this.#flash - dt * 13); // η λάμψη φωτίζει όπλο και χέρια
    if (this.#flash) { g.muzzle.getWorldPosition(this.#spark.position); this.#spark.position.z += 0.12; }
    this.#spark.intensity = 5 * this.#flash;
    this.relight();
    if ((this.#odd = !this.#odd)) this.#gl.shadowMap.needsUpdate = true; // σκιά σε κάθε δεύτερο καρέ, για να μη ζεσταίνεται το κινητό
    this.#gl.render(this.#scene, this.#cam);
  }

  #fly(dt) { // καμπύλη προς τα εκεί που θα σκάσει, περίπου 8 μέτρα μπροστά
    const o = this.#flying; o.age += dt;
    const k = o.age / 0.85;
    if (k >= 1) { this.#scene.remove(o.fly); this.#flying = null; return; }
    const to = [0, -0.62, -8];
    o.fly.position.set(o.from.x + (to[0] - o.from.x) * k, o.from.y + (to[1] - o.from.y) * k + Math.sin(k * Math.PI) * 1.15, o.from.z + (to[2] - o.from.z) * k);
    o.fly.rotateX(-dt * 13); o.fly.rotateZ(dt * 5);
  }

  // Το όπλο όπως φαίνεται τώρα, για τη φωτογραφία του kill.
  picture() {
    if (!this.ready || !this.#now) return null;
    this.#gl.render(this.#scene, this.#cam);
    const c = document.createElement('canvas'); c.width = this.canvas.width; c.height = this.canvas.height;
    c.getContext('2d').drawImage(this.canvas, 0, 0);
    return c;
  }
  // Για εικονίδια και τεστ: παγώνει σε συγκεκριμένο καρέ.
  freeze(name, frame) { this.stop(); this.#show(name); this.#resize(); this.#now.mixer.setTime(frame / FPS); this.#rig.position.set(0, 0, 0); this.#rig.rotation.set(0, 0, 0); this.#gl.shadowMap.needsUpdate = true; this.#gl.render(this.#scene, this.#cam); return { muzzle: this.spot('muzzle'), port: this.spot('port') }; }
}
