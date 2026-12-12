// Walking guide (12 Dec, owner: "a photorealistic one for fun, from settings, we can enable"). A Microsoft Rocketbox character
// (MIT; avatar.glb beside the page, built by scripts/avatar/build_avatar.py with an 'idle' and a 'walk' clip) walks a little
// ahead in walk mode: along the route when one is shown (it leads you there), else in the direction you look. It stops short of
// walls (the collision mesh), plays 'walk' while it moves and 'idle' when it stands. Off by default: Settings > Walking guide.
// Nothing is fetched until it is switched on. Uses the main overlay's camState; window.nammaPoi.route() for the route.
{
  const AV = { on: localStorage.getItem('nammaAvatar') === '1', ent: null, loading: false, pos: null, yaw: 0, state: '', t: 0, h: 1, yawOff: 0 };
  window.nammaAvatar = AV;
  const app = () => window.app;
  const walkMode = () => { const v = window.viewer; return !!(v && v.state && v.state.cameraMode === 'walk'); };
  const floorY = (c) => { const w = window.nammaWalk; return c.y - ((w && w.eyeHeight) || 1.15) - ((w && w.hoverHeight) || 0.2); };
  const wallAhead = (x, y, z, dx, dz, max) => {                               // distance to the first wall at chest height, or max
    const w = window.nammaWalk, col = w && (w.collision || w._collision); if (!col || typeof col.queryRay !== 'function') return max;
    try { const h = col.queryRay(x, y, z, dx, 0, dz, max); return h && Number.isFinite(h.x) ? Math.hypot(h.x - x, h.z - z) : max; } catch (e) { return max; } };

  const clear = (x, fy, z, dx, dz, max) => Math.min(...[0.35, 1.0, 1.6].map((hh) => wallAhead(x, fy + hh, z, dx, dz, max)));   // knee, chest, head: a window is open only at chest height
  const floorAt = (x, y, z) => {                                              // true if there is floor under (x, z) near height y
    const w = window.nammaWalk, col = w && (w.collision || w._collision); if (!col || typeof col.queryRay !== 'function') return true;
    try { const h = col.queryRay(x, y + 1.0, z, 0, -1, 0, 2.2); return !!(h && Number.isFinite(h.y) && Math.abs(h.y - y) < 0.45); } catch (e) { return true; } };
  function load() {
    const a = app(); if (!a || AV.loading || AV.ent) return; AV.loading = true;
    a.assets.loadFromUrl('./avatar.glb', 'container', (err, asset) => {
      AV.loading = false; if (err || !asset) { console.warn('walking guide: no avatar.glb', err); AV.on = false; sync(); return; }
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
      // skeleton spans toe to the top of the head (HeadNub); scaled to 1.75 m (tour units are metres), feet on y = 0
      e.setLocalScale(1, 1, 1); e.setLocalPosition(0, 0, 0); holder.setPosition(0, 0, 0); let lo = Infinity, hi = -Infinity;
      e.find((n) => /^Bip01/.test(n.name || '')).forEach((n) => { const y = n.getPosition().y; lo = Math.min(lo, y); hi = Math.max(hi, y); });
      const ht = hi - lo, s = Number.isFinite(ht) && ht > 0.05 ? 1.75 / ht : 1; e.setLocalScale(s, s, s); e.setLocalPosition(0, Number.isFinite(lo) ? -lo * s : 0, 0);
      // the viewer lights nothing (the splats carry their own light), so meshes came out black (12 Dec): each material shows its
      // own colour texture as emitted light, a little under full so it sits in the photographed room
      e.findComponents('render').forEach((rc) => rc.meshInstances.forEach((mi) => { const m = mi.material; if (!m || !('emissiveMap' in m)) return;
        m.emissiveMap = m.diffuseMap || null; if (m.emissive && m.emissive.set) m.emissive.set(1, 1, 1); m.emissiveIntensity = 0.92;
        m.useLighting = false; m.useSkybox = false; m.normalMap = null; if (m.diffuse && m.diffuse.set) m.diffuse.set(0, 0, 0); m.update(); }));
      const lt = null;
      AV.ent = holder; AV.inner = e; AV.light = lt; AV.state = ''; setAnim('idle'); console.info('walking guide ready', { scale: +s.toFixed(3), clips: Object.keys(AV.clips).join(','), channels: (AV.clips.walk || {ch: []}).ch.length }); });
  }
  // pose of clip c at time t into out[i] (4 numbers per channel)
  function sample(c, t, out) { const q = t % c.dur;
    c.ch.forEach((h, i) => { const T = h.t, n = T.length, k = h.rot ? 4 : 3; let j = 0;
      if (q <= T[0]) j = 0; else if (q >= T[n - 1]) j = n - 2; else { let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= q) lo = m; else hi = m; } j = lo; }
      const j1 = Math.min(j + 1, n - 1), u = T[j1] > T[j] ? Math.max(0, Math.min(1, (q - T[j]) / (T[j1] - T[j]))) : 0, o = out[i] || (out[i] = [0, 0, 0, 1]);
      for (let d = 0; d < k; d++) o[d] = h.v[j * k + d] * (1 - u) + h.v[j1 * k + d] * u; }); }
  const A = [], B = [];
  function animate(dt) { const cl = AV.clips; if (!cl || !cl[AV.state]) return;
    AV.ct = (AV.ct || 0) + dt * (AV.speed || 1); AV.fade = Math.max(0, (AV.fade || 0) - dt / 0.25);
    const cur = cl[AV.state]; sample(cur, AV.ct, A);
    const old = AV.fade > 0 && cl[AV.prev] && cl[AV.prev].ch.length === cur.ch.length ? cl[AV.prev] : null; if (old) sample(old, AV.pt || 0, B);
    cur.ch.forEach((h, i) => { const a = A[i], w = old ? AV.fade : 0, b = old ? B[i] : a;
      if (h.rot) { const s = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) < 0 ? -1 : 1;
        let x = a[0] * (1 - w) + s * b[0] * w, y = a[1] * (1 - w) + s * b[1] * w, z = a[2] * (1 - w) + s * b[2] * w, W = a[3] * (1 - w) + s * b[3] * w; const l = Math.hypot(x, y, z, W) || 1;
        h.ent.setLocalRotation(x / l, y / l, z / l, W / l); }
      else h.ent.setLocalPosition(a[0] * (1 - w) + b[0] * w, a[1] * (1 - w) + b[1] * w, a[2] * (1 - w) + b[2] * w); }); }
  function setAnim(n, speed) { if (!AV.clips || !AV.clips[n]) return;
    if (AV.state !== n) { AV.prev = AV.state; AV.pt = AV.ct || 0; AV.state = n; AV.ct = 0; AV.fade = AV.prev ? 1 : 0; }
    AV.speed = speed || 1; }

  function routeTarget(c, ahead) {                                            // the point `ahead` m along the route past the closest point
    const r = window.nammaPoi && window.nammaPoi.route && window.nammaPoi.route(); const p = r && r.points; if (!p || p.length < 2) return null;
    let bi = 0, bt = 0, bd = Infinity;
    for (let i = 0; i < p.length - 1; i++) { const ax = p[i][0], az = p[i][2], dx = p[i + 1][0] - ax, dz = p[i + 1][2] - az, L2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.z - az) * dz) / L2)), d = Math.hypot(ax + dx * t - c.x, az + dz * t - c.z);
      if (d < bd) { bd = d; bi = i; bt = t; } }
    let left = ahead, i = bi, t = bt;
    while (i < p.length - 1) { const dx = p[i + 1][0] - p[i][0], dz = p[i + 1][2] - p[i][2], L = Math.hypot(dx, dz), rest = (1 - t) * L;
      if (rest >= left) { const u = t + left / (L || 1); return { x: p[i][0] + dx * u, y: p[i][1] + (p[i + 1][1] - p[i][1]) * u, z: p[i][2] + dz * u, dx: dx / (L || 1), dz: dz / (L || 1) }; }
      left -= rest; i++; t = 0; }
    const e = p[p.length - 1], q = p[p.length - 2], L = Math.hypot(e[0] - q[0], e[2] - q[2]) || 1;
    return { x: e[0], y: e[1], z: e[2], dx: (e[0] - q[0]) / L, dz: (e[2] - q[2]) / L, end: true };
  }

  let last = performance.now();
  function frame() {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (AV.on && !AV.ent) load();
    const show = AV.on && AV.ent && walkMode(), c = show ? camState() : null;
    if (AV.ent) AV.ent.enabled = !!(show && c);
    if (show && c) {
      const fl = Math.hypot(c.fx, c.fz) || 1, fx = c.fx / fl, fz = c.fz / fl, fy = floorY(c);
      let tg = routeTarget(c, 1.8);
      if (!tg) { const d = Math.min(1.8, clear(c.x, fy, c.z, fx, fz, 2.5) - 0.45);
        if (d < 0.7) { AV.ent.enabled = false; AV.pos = null; requestAnimationFrame(frame); return; }      // a wall right ahead: no room for it
        tg = { x: c.x + fx * d, y: fy, z: c.z + fz * d, dx: fx, dz: fz }; }
      const tdx = tg.x - c.x, tdz = tg.z - c.z, tl = Math.hypot(tdx, tdz) || 1;
      if (!floorAt(tg.x, fy, tg.z) || clear(c.x, fy, c.z, tdx / tl, tdz / tl, tl + 0.3) < tl - 0.05) { AV.ent.enabled = false; AV.pos = null; requestAnimationFrame(frame); return; }   // no floor there (a window, 12 Dec)
      if (!AV.pos) AV.pos = { x: tg.x, y: tg.y, z: tg.z };
      const k = Math.min(1, dt * 3.5), ox = AV.pos.x, oz = AV.pos.z;
      AV.pos.x += (tg.x - AV.pos.x) * k; AV.pos.z += (tg.z - AV.pos.z) * k; AV.pos.y += (tg.y - AV.pos.y) * Math.min(1, dt * 6);
      const sp = Math.hypot(AV.pos.x - ox, AV.pos.z - oz) / Math.max(dt, 1e-3);
      const want = Math.atan2(sp > 0.15 ? AV.pos.x - ox : tg.dx, sp > 0.15 ? AV.pos.z - oz : tg.dz) * 180 / Math.PI;
      let dy = ((want - AV.yaw + 540) % 360) - 180; AV.yaw += dy * Math.min(1, dt * 6);
      AV.ent.setPosition(AV.pos.x, AV.pos.y, AV.pos.z); AV.ent.setEulerAngles(0, AV.yaw + AV.yawOff, 0);
      AV.t = sp > 0.25 ? now : AV.t;
      if (now - AV.t < 250) setAnim('walk', Math.max(0.6, Math.min(1.6, sp / 1.3))); else setAnim('idle', 1);
      animate(dt);
    } else AV.pos = null;
    requestAnimationFrame(frame);
  }

  function sync() { const b = document.getElementById('nm-avv'); if (b) b.textContent = AV.on ? 'On' : 'Off';
    document.querySelectorAll('#nm-avgrp button').forEach((x) => x.classList.toggle('nm-on', (x.dataset.v === '1') === AV.on));
    try { localStorage.setItem('nammaAvatar', AV.on ? '1' : '0'); } catch (e) {} }
  AV.set = (on) => { AV.on = !!on; sync(); if (on && !walkMode() && typeof toast === 'function') toast('Walking guide: switch to walk mode (the person button) to see it.', false, 3500); };
  const row = () => { const sp = document.querySelector('.sse-settingsPanel'); if (!sp) return setTimeout(row, 500); if (document.getElementById('nm-avgrp')) return;
    const g = document.createElement('div'); g.className = 'sse-settingsGroup'; g.id = 'nm-avgrp';
    g.innerHTML = '<div class="sse-settingsRow"><div style="cursor:default">Walking guide</div><div id="nm-avv" style="cursor:default;font-size:12px"></div></div>'
      + '<div class="sse-settingsRow nm-qrow"><button data-v="0" title="No guide">Off</button><button data-v="1" title="A person walks ahead of you in walk mode, along your route">On</button></div>';
    const q = document.getElementById('nm-qgrp'); q && q.nextSibling ? sp.insertBefore(g, q.nextSibling) : sp.appendChild(g);
    g.querySelectorAll('button').forEach((x) => { x.onclick = (ev) => { ev.stopPropagation(); AV.set(x.dataset.v === '1'); }; }); sync(); };
  row(); requestAnimationFrame(frame);
}
