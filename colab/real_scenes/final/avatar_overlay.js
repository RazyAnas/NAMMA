// Third-person view (12 Dec; owner: "a photorealistic one for fun, from settings, we can enable", then "it should be like a
// game, views adjustable like GTA San Andreas, height adjustable, colours matching the surroundings"). A Microsoft Rocketbox
// character (MIT; avatar.glb beside the page, built by scripts/avatar/build_avatar.py with an 'idle' and a 'walk' clip) IS the
// walker: it stands where walk mode puts you, WASD / the joystick move it, and the camera sits behind it on the line you look
// along, so dragging the mouse (or a finger) orbits the view around the person and does not move them. The wheel zooms. The
// camera is pulled in when a wall is behind it. The person faces the way they walk, plays 'walk' at your speed and 'idle'
// when you stop. Its colours are tinted to the light of the room around it (the average of the rendered picture, the person
// left out). Settings > Third-person view: On / Off, the person's height, the camera distance. Off by default; nothing is
// fetched until it is switched on. While it is on, camState() (routes, floor plan, assistant) reports the person's position.
{
  const ls = (k, d) => { try { const v = parseFloat(localStorage.getItem(k)); return Number.isFinite(v) ? v : d; } catch (e) { return d; } };
  const AV = { on: localStorage.getItem('nammaAvatar') === '1', ent: null, loading: false, yaw: 0, state: '', eye: null,
    ht: ls('nammaAvH', 1.72), dist: ls('nammaAvD', 2.6), camD: 2.6, tint: [1, 1, 1], hooked: false };
  window.nammaAvatar = AV;
  const app = () => window.app;
  const walkMode = () => { const v = window.viewer; return !!(v && v.state && v.state.cameraMode === 'walk'); };
  const col = () => { const w = window.nammaWalk, c = w && (w.collision || w._collision); return c && typeof c.queryRay === 'function' ? c : null; };
  const ray = (x, y, z, dx, dy, dz, max) => { const c = col(); if (!c) return null; try { const h = c.queryRay(x, y, z, dx, dy, dz, max); return h && Number.isFinite(h.x) ? h : null; } catch (e) { return null; } };

  function load() {
    const a = app(); if (!a || AV.loading || AV.ent) return; AV.loading = true;
    a.assets.loadFromUrl('./avatar.glb', 'container', (err, asset) => {
      AV.loading = false; if (err || !asset) { console.warn('third-person: no avatar.glb', err); AV.on = false; sync(); return; }
      const r = asset.resource, e = r.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
      const holder = new e.constructor('nm-avatar'); holder.addChild(e); a.root.addChild(holder);
      // the viewer's engine build has no anim component (only camera, light, render, gsplat, script), so the clips are played
      // here: each glTF track's curves are sampled by hand and written to the bones (linear; rotations normalised)
      AV.clips = {}; const byName = {};
      (r.animations || []).forEach((an) => { const tr = an.resource; if (!tr || !tr.curves) return;
        const nm = (tr.name || an.name || '').toLowerCase().includes('walk') ? 'walk' : 'idle';
        const ch = []; tr.curves.forEach((cv) => cv.paths.forEach((pt) => { const leaf = pt.entityPath[pt.entityPath.length - 1];
          const ent = byName[leaf] || (byName[leaf] = e.findByName(leaf)); const prop = pt.propertyPath[0];
          if (ent && (prop === 'localRotation' || prop === 'localPosition')) ch.push({ ent, rot: prop === 'localRotation', t: tr.inputs[cv.input].data, v: tr.outputs[cv.output].data }); }));
        AV.clips[nm] = { dur: tr.duration || 1, ch }; });
      // height from its bones in world space (a skinned mesh's own box is in its bind space, 95x off on 12 Dec): the Bip01
      // skeleton spans toe to the top of the head (HeadNub). Tour units are metres.
      e.setLocalScale(1, 1, 1); e.setLocalPosition(0, 0, 0); holder.setPosition(0, 0, 0); let lo = Infinity, hi = -Infinity;
      e.find((n) => /^Bip01/.test(n.name || '')).forEach((n) => { const y = n.getPosition().y; lo = Math.min(lo, y); hi = Math.max(hi, y); });
      AV.base = Number.isFinite(hi - lo) && hi - lo > 0.05 ? [lo, hi - lo] : [0, 1];
      // the viewer lights nothing (the splats carry their own light), so meshes came out black (12 Dec): each material shows its
      // own colour texture as emitted light, tinted to the room (tint(), below)
      AV.mats = [];
      e.findComponents('render').forEach((rc) => rc.meshInstances.forEach((mi) => { const m = mi.material; if (!m || !('emissiveMap' in m)) return;
        m.emissiveMap = m.diffuseMap || null; if (m.emissive && m.emissive.set) m.emissive.set(1, 1, 1); m.emissiveIntensity = 1;
        m.useLighting = false; m.useSkybox = false; m.normalMap = null; if (m.diffuse && m.diffuse.set) m.diffuse.set(0, 0, 0); m.update(); AV.mats.push(m); }));
      AV.ent = holder; AV.inner = e; AV.state = ''; setHeight(AV.ht); setAnim('idle'); applyTint();
      if (!AV.hooked) { AV.hooked = true; a.on('update', tick); a.on('frameend', sampleRoom); }   // after the viewer's own update: it has just placed the camera
      console.info('third-person ready', { clips: Object.keys(AV.clips).join(','), channels: (AV.clips.walk || { ch: [] }).ch.length }); });
  }
  function setHeight(h) { AV.ht = Math.max(1.3, Math.min(2.1, h)); try { localStorage.setItem('nammaAvH', AV.ht.toFixed(2)); } catch (x) {}
    if (!AV.inner) return; const s = AV.ht / AV.base[1]; AV.inner.setLocalScale(s, s, s); AV.inner.setLocalPosition(0, -AV.base[0] * s, 0); }

  // pose of clip c at time t into out[i] (4 numbers per channel)
  function sample(c, t, out) { const q = t % c.dur;
    c.ch.forEach((h, i) => { const T = h.t, n = T.length, k = h.rot ? 4 : 3; let j = 0;
      if (q <= T[0]) j = 0; else if (q >= T[n - 1]) j = n - 2; else { let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= q) lo = m; else hi = m; } j = lo; }
      const j1 = Math.min(j + 1, n - 1), u = T[j1] > T[j] ? Math.max(0, Math.min(1, (q - T[j]) / (T[j1] - T[j]))) : 0, o = out[i] || (out[i] = [0, 0, 0, 1]);
      for (let d = 0; d < k; d++) o[d] = h.v[j * k + d] * (1 - u) + h.v[j1 * k + d] * u; }); }
  const A = [], B = [];
  function animate(dt) { const cl = AV.clips; if (!cl || !cl[AV.state]) return;
    AV.ct = (AV.ct || 0) + dt * (AV.speed || 1); AV.pt = (AV.pt || 0) + dt; AV.fade = Math.max(0, (AV.fade || 0) - dt / 0.2);
    const cur = cl[AV.state]; sample(cur, AV.ct, A);
    const old = AV.fade > 0 && cl[AV.prev] && cl[AV.prev].ch.length === cur.ch.length ? cl[AV.prev] : null; if (old) sample(old, AV.pt, B);
    cur.ch.forEach((h, i) => { const a = A[i], w = old ? AV.fade : 0, b = old ? B[i] : a;
      if (h.rot) { const s = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) < 0 ? -1 : 1;
        const x = a[0] * (1 - w) + s * b[0] * w, y = a[1] * (1 - w) + s * b[1] * w, z = a[2] * (1 - w) + s * b[2] * w, W = a[3] * (1 - w) + s * b[3] * w, l = Math.hypot(x, y, z, W) || 1;
        h.ent.setLocalRotation(x / l, y / l, z / l, W / l); }
      else h.ent.setLocalPosition(a[0] * (1 - w) + b[0] * w, a[1] * (1 - w) + b[1] * w, a[2] * (1 - w) + b[2] * w); }); }
  function setAnim(n, speed) { if (!AV.clips || !AV.clips[n]) return;
    if (AV.state !== n) { AV.prev = AV.state; AV.pt = AV.ct || 0; AV.state = n; AV.ct = 0; AV.fade = AV.prev ? 1 : 0; }
    AV.speed = speed || 1; }

  // every frame, inside the engine's update, right after the viewer has put the camera at the walker's eye
  let last = null, moveT = 0;
  function tick(dt) {
    const a = app(), cam = a && a.root.findComponents('camera')[0]; if (!AV.ent || !cam) return;
    const show = AV.on && walkMode(); AV.ent.enabled = show;
    if (!show) { AV.eye = null; last = null; return; }
    const ce = cam.entity, p = ce.getPosition(), f = ce.forward, ex = p.x, ey = p.y, ez = p.z;
    const fl = Math.hypot(f.x, f.z) || 1; AV.eye = { x: ex, y: ey, z: ez, fx: f.x / fl, fz: f.z / fl };
    const w = window.nammaWalk, hit = ray(ex, ey, ez, 0, -1, 0, 3.5);
    const fy = hit ? hit.y : ey - ((w && w.eyeHeight) || 1.2) - ((w && w.hoverHeight) || 0.2);
    // facing: the way it walks (GTA: the person turns to the direction of travel, the camera stays where you put it)
    let sp = 0; if (last && dt > 0) { const vx = ex - last[0], vz = ez - last[1]; sp = Math.hypot(vx, vz) / dt;
      if (sp > 0.2) { const want = Math.atan2(vx, vz) * 180 / Math.PI, d = ((want - AV.yaw + 540) % 360) - 180; AV.yaw += d * Math.min(1, dt * 10); } }
    last = [ex, ez];
    AV.ent.setPosition(ex, fy, ez); AV.ent.setEulerAngles(0, AV.yaw, 0);
    if (sp > 0.25) moveT = 0.2; else moveT -= dt;
    if (moveT > 0) setAnim('walk', Math.max(0.6, Math.min(1.9, sp / 1.3))); else setAnim('idle', 1);
    animate(dt);
    // camera: behind the person on the line you look along, from a point a little above the head; pulled in by walls
    const px = ex, py = fy + AV.ht + 0.12, pz = ez, want = AV.dist;
    const back = ray(px, py, pz, -f.x, -f.y, -f.z, want + 0.4), room = back ? Math.max(0.3, Math.hypot(back.x - px, back.y - py, back.z - pz) - 0.3) : want;
    const tgt = Math.min(want, room); AV.camD = tgt < AV.camD ? tgt : AV.camD + (tgt - AV.camD) * Math.min(1, dt * 4);
    const cy = Math.max(fy + 0.25, py - f.y * AV.camD);
    ce.setPosition(px - f.x * AV.camD, cy, pz - f.z * AV.camD);
    if (AV.fit) { AV.fit = false; AV.yaw = Math.atan2(f.x, f.z) * 180 / Math.PI; makeRoom(px, py, pz, f, room, fy); }   // faces where you look
    AV.inner.enabled = AV.camD > 0.6;                                       // too close (a wall right behind): first person for a moment
    a.renderNextFrame = true;
  }

  // switched on with a wall right behind you (the first spot often is): step forward, so the camera fits behind the person
  function makeRoom(px, py, pz, f, room, fy) {
    const need = Math.min(AV.dist, 1.8) - room; if (need < 0.2) return; const w = window.nammaWalk; if (!w || !w._position) return;
    const fl = Math.hypot(f.x, f.z) || 1, dx = f.x / fl, dz = f.z / fl, ahead = ray(px, fy + 1.0, pz, dx, 0, dz, 4), free = ahead ? Math.hypot(ahead.x - px, ahead.z - pz) - 0.6 : 3.4;
    const step = Math.min(need, free); if (step < 0.2) return;
    [w._position, w._prevPosition].forEach((v) => { if (v && 'x' in v) { v.x += dx * step; v.z += dz * step; } });
    AV.camD = 0.3; }

  // the room's light: every 12th frame, the rendered picture (24 x 24) without the person's box, averaged
  let nF = 0; const cv2 = document.createElement('canvas'); cv2.width = cv2.height = 24; let cx2 = null, noTint = false;
  function sampleRoom() {
    if (noTint || !AV.on || !AV.ent || !AV.ent.enabled || (++nF % 12)) return;
    const a = app(), gc = a && a.graphicsDevice && a.graphicsDevice.canvas, cam = a && a.root.findComponents('camera')[0]; if (!gc || !cam) return;
    try {
      cx2 = cx2 || cv2.getContext('2d', { willReadFrequently: true }); cx2.drawImage(gc, 0, 0, 24, 24); const d = cx2.getImageData(0, 0, 24, 24).data;
      const pp = AV.ent.getPosition(), V = pp.constructor, s1 = new V(), s2 = new V();
      cam.worldToScreen(new V(pp.x, pp.y, pp.z), s1); cam.worldToScreen(new V(pp.x, pp.y + AV.ht, pp.z), s2);
      const k = 24 / (gc.clientWidth || gc.width), hy = Math.abs(s1.y - s2.y) * k, x0 = Math.min(s1.x, s2.x) * k - hy * 0.3, x1 = Math.max(s1.x, s2.x) * k + hy * 0.3,
        y0 = Math.min(s1.y, s2.y) * k, y1 = Math.max(s1.y, s2.y) * k;
      let r = 0, g = 0, b = 0, n = 0;
      for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) { if (x >= x0 && x <= x1 && y >= y0 && y <= y1) continue; const i = (y * 24 + x) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
      if (n < 20) return; r /= n * 255; g /= n * 255; b /= n * 255;
      const L = 0.2126 * r + 0.7152 * g + 0.0722 * b || 1e-3, lvl = Math.max(0.55, Math.min(1.15, L / 0.55)), mix = (c) => Math.max(0.82, Math.min(1.2, 1 + (c / L - 1) * 0.45));
      const t = [lvl * mix(r), lvl * mix(g), lvl * mix(b)]; AV.tint = AV.tint.map((v, i) => v + (t[i] - v) * 0.35); applyTint();
    } catch (e) { noTint = true; console.warn('third-person: room colour not readable here', e && e.message); }
  }
  function applyTint() { (AV.mats || []).forEach((m) => { if (m.emissive && m.emissive.set) { m.emissive.set(AV.tint[0], AV.tint[1], AV.tint[2]); m.update(); } }); }

  // wheel: camera distance, while the view is third person
  window.addEventListener('wheel', (e) => { if (!(AV.on && AV.ent && walkMode()) || e.target.tagName !== 'CANVAS') return;
    AV.dist = Math.max(1.2, Math.min(6, AV.dist * Math.exp(e.deltaY * 0.0012))); try { localStorage.setItem('nammaAvD', AV.dist.toFixed(2)); } catch (x) {}
    syncVals(); e.preventDefault(); e.stopImmediatePropagation(); }, { capture: true, passive: false });

  // the ticker only loads the file once it is switched on (the engine hook starts with the file)
  (function wait() { if (AV.on && !AV.ent) load(); setTimeout(wait, 400); })();

  function syncVals() { const h = document.getElementById('nm-avh'), d = document.getElementById('nm-avd');
    if (h) { h.value = AV.ht; h.previousElementSibling.lastChild.textContent = AV.ht.toFixed(2) + ' m'; }
    if (d) { d.value = AV.dist; d.previousElementSibling.lastChild.textContent = AV.dist.toFixed(1) + ' m'; } }
  function sync() { const b = document.getElementById('nm-avv'); if (b) b.textContent = AV.on ? 'On' : 'Off';
    document.querySelectorAll('#nm-avgrp button').forEach((x) => x.classList.toggle('nm-on', (x.dataset.v === '1') === AV.on));
    document.querySelectorAll('#nm-avgrp .nm-avs').forEach((x) => { x.style.display = AV.on ? '' : 'none'; });
    try { localStorage.setItem('nammaAvatar', AV.on ? '1' : '0'); } catch (e) {} syncVals(); }
  AV.set = (on) => { AV.on = !!on; AV.fit = !!on; sync(); const v = window.viewer;
    if (on && v && v.state && v.state.cameraMode !== 'walk') { try { v.state.cameraMode = 'walk'; } catch (e) {} }
    const a = app(); if (a) a.renderNextFrame = true; };
  AV.setHeight = (h) => { setHeight(h); syncVals(); };
  const row = () => { const sp = document.querySelector('.sse-settingsPanel'); if (!sp) return setTimeout(row, 500); if (document.getElementById('nm-avgrp')) return;
    const g = document.createElement('div'); g.className = 'sse-settingsGroup'; g.id = 'nm-avgrp';
    const slider = (id, lab, mn, mx, st) => '<div class="sse-settingsRow nm-avs" style="flex-direction:column;align-items:stretch;gap:4px">'
      + '<div style="display:flex;justify-content:space-between;cursor:default"><span>' + lab + '</span><span style="font-size:12px;opacity:.8"></span></div>'
      + '<input id="' + id + '" type="range" min="' + mn + '" max="' + mx + '" step="' + st + '" style="width:100%;accent-color:#e8a96b"></div>';
    g.innerHTML = '<div class="sse-settingsRow"><div style="cursor:default">Third-person view</div><div id="nm-avv" style="cursor:default;font-size:12px"></div></div>'
      + '<div class="sse-settingsRow nm-qrow"><button data-v="0" title="Your own eyes">Off</button><button data-v="1" title="See yourself as a person in the room; drag to look around them, wheel to zoom">On</button></div>'
      + slider('nm-avh', 'Person height', 1.4, 2.0, 0.01) + slider('nm-avd', 'Camera distance', 1.2, 6, 0.1);
    const q = document.getElementById('nm-qgrp'); q && q.nextSibling ? sp.insertBefore(g, q.nextSibling) : sp.appendChild(g);
    g.querySelectorAll('button').forEach((x) => { x.onclick = (ev) => { ev.stopPropagation(); AV.set(x.dataset.v === '1'); }; });
    const h = g.querySelector('#nm-avh'), d = g.querySelector('#nm-avd');
    h.oninput = () => AV.setHeight(parseFloat(h.value));
    d.oninput = () => { AV.dist = parseFloat(d.value); try { localStorage.setItem('nammaAvD', AV.dist.toFixed(2)); } catch (x) {} syncVals(); };
    [h, d].forEach((x) => ['pointerdown', 'keydown', 'wheel'].forEach((t) => x.addEventListener(t, (ev) => ev.stopPropagation())));
    sync(); };
  row();
}
