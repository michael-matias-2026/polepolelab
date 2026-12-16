(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const all = selector => [...document.querySelectorAll(selector)];
  const {labels, packs, links} = JSON.parse(byId('content').textContent);
  const url = new URL(location.href);
  const capture = url.searchParams.has('capture');
  const player = byId('player'), hero = byId('hero'), canvas = byId('saddle');
  const bar = byId('sticky'), controls = byId('controls'), seek = byId('seek');
  // Protect the complete line boxes (including the edges of a wrapped
  // caption), whole actions, and the player's non-text controls.
  const protectedBoxes = all([
    '#demo', 'header', '#intro .pitch', '.actions', '.art', '.top-tools',
    '#loading', '#unavailable', '#trace p', '.north', '.marker', '.chooser',
    '.hints', '.essentials li', '.availability', '.terms', 'figcaption', '.names',
    '#reserve', 'footer'
  ].join(',')).concat(controls);
  let railHeight = 0;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width: 700px), (max-aspect-ratio: 4/5)');
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const twoPaints = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const speeds = [1, 3, 10, 30];
  // Three scenic starting points. Seeking still reaches the whole OSM path.
  const starts = [595, 4105.21, 3120];
  const camera = {route: 1, metres: starts[1], yaw: -.031, pitch: -.041, grey: false};
  let lang, view, map = false, running = false, dragging, queued = 0, last = 0;
  let speed = 0, hint, loading, animationAllowed = true, loaded = 0;

  // French is also rendered by the builder. Store only an explicit choice.
  const text = (key, n) => labels[lang][key].replace('{n}', n);
  function language(next, remember) {
    lang = next;
    document.documentElement.lang = lang;
    for (const el of all('[data-t]')) el.textContent = text(el.dataset.t);
    for (const [source, attribute] of [['label','aria-label'], ['alt','alt'], ['meta','content']]) {
      for (const el of all('[data-' + source + ']')) el.setAttribute(attribute, text(el.dataset[source]));
    }
    for (const el of all('[data-lang]')) el.setAttribute('aria-pressed', el.dataset.lang === lang);
    for (const el of all('.book')) el.href = links[lang];
    if (remember) {
      try { localStorage.setItem('cheval-language', lang); } catch {}
    }
    labelsForRide();
    progress(loaded);
    fit();
  }
  let preference;
  try { preference = localStorage.getItem('cheval-language'); } catch {}
  const query = url.searchParams.get('lang');
  const explicit = query === 'fr' || query === 'en';
  language(explicit ? query : preference === 'en' ? 'en' : 'fr', explicit);
  for (const button of all('[data-lang]')) {
    button.addEventListener('click', () => {
      language(button.dataset.lang, true);
      url.searchParams.set('lang', lang);
      try { history.replaceState(null, '', url.href); } catch {}
    });
  }
  byId('dismiss')?.addEventListener('click', () => {
    byId('demo').remove();
    fit();
  });

  // No terrain, film, gallery or map request on the opening screen.
  const below = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) if (isIntersecting) {
      target.src = target.dataset.src;
      below.unobserve(target);
    }
  });
  for (const el of all('[data-src]')) below.observe(el);

  // Use the physical height, including the bottom safe area and any
  // extra line from enlarged type. CSS also leaves 16px of clear space.
  function fit() {
    hero.style.setProperty('--demo-height', (byId('demo')?.offsetHeight || 0) + 'px');
    if (phone.matches) {
      bar.hidden = false;
      railHeight = Math.ceil(bar.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--bar-height', railHeight + 'px');
    }
    updateBar();
  }
  function updateBar() {
    if (!phone.matches) { bar.hidden = true; return; }
    const vp = window.visualViewport;
    const end = vp ? Math.min(innerHeight, vp.offsetTop + vp.height) : innerHeight;
    const limit = end - railHeight - 16;
    // Hide duplicate actions. A manual scroll can stop on any line of
    // copy, so also yield the rail whenever it would cover a reading area.
    const book = byId('facts').querySelector('.book').getBoundingClientRect();
    bar.hidden = (player.hidden && byId('intro').querySelector('.book').getBoundingClientRect().bottom > 0)
      || (book.top < end && book.bottom > 0) || byId('reserve').getBoundingClientRect().top < end
      || protectedBoxes.some(el => {
        const r = el.getBoundingClientRect();
        // A tight line-height can put the first glyphs above the box
        // (notably the price and duration). Yield before they enter.
        return r.height && r.bottom > limit - 2 && r.top < innerHeight + 4;
      });
  }
  window.addEventListener('scroll', updateBar, {passive: true});
  window.addEventListener('resize', fit);
  window.visualViewport?.addEventListener('resize', fit);
  window.visualViewport?.addEventListener('scroll', updateBar, {passive: true});
  new ResizeObserver(fit).observe(document.body);
  if (byId('demo')) new ResizeObserver(fit).observe(byId('demo'));
  fit();

  function progress(value) {
    loaded = value;
    byId('progress').value = value;
    byId('loaded').textContent = text('percent', value);
    byId('load-text').dataset.t = value >= 85 ? 'preparing' : 'progress';
    byId('load-text').textContent = text(byId('load-text').dataset.t);
  }
  function labelsForRide() {
    byId('speed').textContent = text('factor', speeds[speed]);
    for (const [id, key, icon] of [
      ['toggle', running ? 'pause' : 'play', running ? 'stop' : 'go'],
      ['light', camera.grey ? 'sun' : 'flat', camera.grey ? 'sun' : 'cloud'],
      ['show-map', map ? 'mapClose' : 'mapOpen', map ? 'cross' : 'map']
    ]) {
      const btn = byId(id);
      btn.dataset.label = key;
      btn.setAttribute('aria-label', text(key));
      btn.title = text(key);
      btn.querySelector('use').setAttribute('href', '#' + icon);
    }
    for (const id of ['speed','exit','center']) byId(id).title = text(byId(id).dataset.label);
    byId('show-map').setAttribute('aria-expanded', map);
    seekLabel();
  }
  function seekLabel() {
    seek.setAttribute('aria-valuetext', text('percent', Math.round(seek.value / 10)));
    seek.style.setProperty('--played', seek.value / 10 + '%');
  }

  const scripts = new Map();
  function load(src) {
    if (!scripts.has(src)) {
      scripts.set(src, new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = src;
        el.onload = resolve;
        el.onerror = () => { scripts.delete(src); el.remove(); reject(Error(src)); };
        document.head.append(el);
      }));
    }
    return scripts.get(src);
  }
  async function prepare() {
    // A restricted in-app browser should reach the film without first
    // downloading a scene it cannot draw. The renderer reuses this context.
    await twoPaints();
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance'
    });
    if (!gl || gl.isContextLost()) throw Error('WebGL');
    const total = Object.values(packs).reduce((a,b) => a+b, 0);
    let bytes = 0;
    await Promise.all(Object.entries(packs).map(async ([name, size]) => {
      await load(name);
      bytes += size;
      progress(Math.round(85 * bytes / total));
    }));
    if (capture) await load('movie.js');
    await twoPaints();
    view = await window.createRideView(canvas, window.rideTerrain);
    progress(95);
    await twoPaints();
  }
  async function openRide() {
    player.hidden = false;
    hero.classList.add('in-ride');
    updateBar();
    byId('unavailable').hidden = true;
    byId('exit').focus({preventScroll: true});
    if (hero.getBoundingClientRect().top < -5 || hero.getBoundingClientRect().bottom > innerHeight) {
      hero.scrollIntoView({block: 'start'});
    }
    try {
      if (!view) {
        byId('loading').hidden = false;
        if (!loading) {
          progress(0);
          loading = prepare().finally(() => { loading = null; });
        }
        await loading;
      }
      if (player.hidden || player.dataset.ready === 'webgl') return;
      if (capture) {
        window.__ride = window.captureSession(view, canvas, window.rideTerrain.routes[1]);
        window.__ride.renderAt(Number(url.searchParams.get('capture')) || 0);
      } else {
        running = true;
        last = 0;
        draw(true);
      }
      progress(100);
      byId('loading').hidden = true;
      player.dataset.ready = 'webgl';
      if (capture) return;
      byId('journey').hidden = false;
      labelsForRide();
      updateBar();
      clearTimeout(hint);
      player.classList.remove('guided');
      hint = setTimeout(() => player.classList.add('guided'), 5100);
      redraw();
    } catch (error) {
      if (capture) throw error;
      fallback();
    }
  }
  function stop() {
    cancelAnimationFrame(queued);
    queued = last = 0;
    dragging = null;
    running = false;
    map = false;
    byId('trace').hidden = true;
    clearTimeout(hint);
    byId('loading').hidden = byId('journey').hidden = true;
    delete player.dataset.ready;
  }
  function fallback() {
    stop();
    view = undefined;
    byId('unavailable').hidden = false;
    player.dataset.ready = 'film';
    updateBar();
  }
  function exit() {
    stop();
    player.hidden = true;
    hero.classList.remove('in-ride');
    byId('start').focus({preventScroll: true});
    updateBar();
  }
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    view = undefined;
    if (!player.hidden) fallback();
  });

  function path() { return window.rideTerrain.routes[camera.route]; }
  function updatePosition() {
    const value = Math.round(1000 * camera.metres / (2 * path().half));
    if (+seek.value !== value) {
      seek.value = value;
      seekLabel();
    }
    if (map) dot();
  }
  function draw(active) {
    const stats = view.render({...camera, reduced: motion.matches, active});
    if (stats.preset !== player.dataset.quality) player.dataset.quality = stats.preset;
    updatePosition();
  }
  function frame(time) {
    queued = 0;
    if (!view || player.hidden || !animationAllowed || document.hidden) { last = 0; return; }
    if (running) {
      const dt = last ? clamp((time-last)/1000, 0, .15) : 0;
      camera.metres = Math.min(2*path().half, camera.metres + dt*speeds[speed]*path().pace/3.6);
      if (camera.metres >= 2*path().half) {
        running = false;
        labelsForRide();
      }
    }
    last = running ? time : 0;
    try {
      if (!map) draw(running || !!dragging);
      else updatePosition();
      if (running) redraw();
    } catch { fallback(); }
  }
  function redraw() {
    if (!capture && view && player.dataset.ready === 'webgl' && !queued && !player.hidden &&
        animationAllowed && !document.hidden) queued = requestAnimationFrame(frame);
  }
  function pauseOrResume() {
    if (!running && camera.metres >= 2*path().half) camera.metres = 0;
    running = !running;
    last = 0;
    labelsForRide();
    redraw();
  }
  function recenter() {
    camera.yaw = 0;
    camera.pitch = 0;
    if (map) showMap(false);
    redraw();
  }
  // The trace uses only the same unaltered x,z way nodes as the WebGL path.
  function trace() {
    const d = 'M' + path().points.map(p => p.join(',')).join('L');
    for (const id of ['line', 'halo']) byId(id).setAttribute('d', d);
    dot();
  }
  function dot() {
    const line = byId('line');
    const station = path().half - Math.abs(path().half-camera.metres);
    const pt = line.getPointAtLength(station);
    byId('position').setAttribute('cx', pt.x);
    byId('position').setAttribute('cy', pt.y);
  }
  function showMap(show) {
    map = show;
    byId('trace').hidden = !show;
    if (show) {
      const image = byId('trace').querySelector('img');
      if (!image.src) image.src = image.dataset.map;
      trace();
    }
    labelsForRide();
    updateBar();
    redraw();
  }
  byId('route').addEventListener('change', e => {
    camera.route = +e.target.value;
    camera.metres = starts[camera.route];
    camera.yaw = camera.route === 1 ? -.031 : 0;
    camera.pitch = camera.route === 1 ? -.041 : 0;
    last = 0;
    if (map) trace();
    redraw();
  });
  seek.addEventListener('input', () => {
    camera.metres = +seek.value / 1000 * 2 * path().half;
    seekLabel();
    last = 0;
    if (map) dot();
    redraw();
  });
  byId('speed').addEventListener('click', () => {
    speed = (speed + 1) % speeds.length;
    labelsForRide();
  });
  byId('light').addEventListener('click', () => {
    camera.grey = !camera.grey;
    if (map) showMap(false);
    labelsForRide();
    redraw();
  });
  byId('show-map').addEventListener('click', () => showMap(!map));
  byId('center').addEventListener('click', recenter);
  byId('toggle').addEventListener('click', pauseOrResume);
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || !view || capture) return;
    canvas.setPointerCapture(e.pointerId);
    dragging = {x: e.clientX, y: e.clientY, yaw: camera.yaw, pitch: camera.pitch};
    player.classList.add('guided');
  });
  canvas.addEventListener('pointermove', e => {
    if (!dragging || !e.isPrimary) return;
    const k = 2.45 / canvas.clientHeight;
    camera.yaw = dragging.yaw + (dragging.x-e.clientX)*k;
    camera.pitch = clamp(dragging.pitch+(e.clientY-dragging.y)*k, -.86, .86);
    redraw();
  });
  canvas.addEventListener('lostpointercapture', () => { dragging = null; redraw(); });
  canvas.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') camera.yaw += .14;
    else if (e.key === 'ArrowLeft') camera.yaw -= .14;
    else if (e.key === 'ArrowDown') camera.pitch = Math.max(-.86, camera.pitch-.09);
    else if (e.key === 'ArrowUp') camera.pitch = Math.min(.86, camera.pitch+.09);
    else if (e.key === ' ') pauseOrResume();
    else return;
    e.preventDefault();
    redraw();
  });
  document.addEventListener('keydown', e => {
    if (!player.hidden && e.key === 'Escape') map ? showMap(false) : exit();
  });
  new IntersectionObserver(([entry]) => {
    animationAllowed = entry.isIntersecting;
    last = 0;
    if (animationAllowed) redraw();
  }).observe(hero);
  new ResizeObserver(redraw).observe(canvas);
  document.addEventListener('visibilitychange', () => { last = 0; redraw(); });
  byId('retry').addEventListener('click', openRide);
  byId('exit').addEventListener('click', exit);
  byId('start').addEventListener('click', openRide);
  byId('start').hidden = false;
  if (capture) openRide();
})();
