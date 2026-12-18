document.querySelectorAll('.menu nav a').forEach((a) => a.addEventListener('click', () => a.closest('details').removeAttribute('open')));

const form = document.querySelector('form#book');
form?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const out = form.querySelector('.sent'), btn = form.querySelector('button');
  if ('demo' in form.dataset) { out.textContent = 'This is a sample site, so nothing was sent. On a real site, this request would go straight to the company.'; return; }
  btn.disabled = true;
  try {
    const r = await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(r.status);
    out.textContent = 'Got it. We’ll call you back.'; form.reset();
  } catch { out.textContent = 'That didn’t go through. Please call instead.'; }
  btn.disabled = false;
});

// Count taps on call and text links, once per visit for each kind. Sends no details about the visitor.
(() => {
  const { taps, site } = document.body.dataset; if (!taps) return;
  const seen = new Set();
  const first = (k) => { try { if (sessionStorage.getItem('tap-' + k)) return false; sessionStorage.setItem('tap-' + k, '1'); return true; } catch { return !seen.has(k) && !!seen.add(k); } };
  document.addEventListener('click', (e) => {
    const href = e.target.closest?.('a[href^="tel:"],a[href^="sms:"]')?.getAttribute('href'); if (!href) return;
    const kind = href.startsWith('tel:') ? 'call' : 'text';
    if (first(kind)) fetch(taps + '/tap', { method: 'POST', mode: 'no-cors', keepalive: true, body: JSON.stringify({ site, kind }) }).catch(() => {});
  });
})();
// Turn the dial (drag, arrow keys or the + and - buttons) and the house wakes up.
(() => {
  const box = document.querySelector('.thermo'); if (!box) return;
  const dial = box.querySelector('.dial'), needle = box.querySelector('.needle'), marks = [...box.querySelectorAll('.dial line')];
  const temp = box.querySelector('.temp'), line = box.querySelector('.moment'), moments = JSON.parse(box.dataset.moments);
  const lit = [...document.querySelectorAll('[data-lit]')].map((el) => ({ el, r: el.dataset.lit.split(',').map(Number) }));
  const MIN = +dial.getAttribute('aria-valuemin'), MAX = +dial.getAttribute('aria-valuemax');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, state = { t: MIN };
  let touched = false, said = null;
  window.gsap?.ticker.lagSmoothing(0);   // after a slow frame, catch up instead of falling behind

  const show = () => {
    const t = state.t;
    for (const { el, r } of lit) { const k = Math.min(1, Math.max(0, (t - r[0]) / (r[1] - r[0]))); el.style.opacity = k * k * (3 - 2 * k); }
    needle.style.transform = `rotate(${-135 + (270 * (t - MIN)) / (MAX - MIN)}deg)`;
    const k = (t - MIN) / (MAX - MIN); dial.style.setProperty('--k', k.toFixed(3));
    marks.forEach((m, i) => m.classList.toggle('on', i <= k * (marks.length - 1) + .01));
    const whole = Math.round(t), now = (moments.filter(([at]) => whole >= at).pop() ?? moments[0])[1];
    temp.textContent = whole + '°';
    dial.setAttribute('aria-valuenow', whole); dial.setAttribute('aria-valuetext', `${whole} degrees. ${now}`);
    if (now === said) return;
    said = now; line.textContent = now;
    if (window.gsap && !calm) gsap.fromTo(line, { opacity: 0, y: 7 }, { opacity: 1, y: 0, duration: .4, ease: 'power3.out', overwrite: true });
  };
  const to = (t, secs = .6, ease = 'power2.out') => {
    t = Math.min(MAX, Math.max(MIN, t));
    if (!window.gsap || calm || !secs) { window.gsap?.killTweensOf(state); state.t = t; return show(); }
    gsap.to(state, { t, duration: secs, ease, onUpdate: show, overwrite: true });
  };
  const load = () => lit.forEach(({ el }) => { if (!el.srcset) el.srcset = el.dataset.srcset; });
  const grab = () => { touched = true; load(); };

  // quick presses add up instead of restarting from wherever the dial has got to
  let goal = null, settle;
  const aim = (t, secs) => { grab(); goal = Math.min(MAX, Math.max(MIN, t)); to(goal, secs); clearTimeout(settle); settle = setTimeout(() => { goal = null; }, secs * 1000); };

  const angle = (e) => { const b = dial.getBoundingClientRect(); return Math.atan2(e.clientX - b.left - b.width / 2, b.top + b.height / 2 - e.clientY) * 180 / Math.PI; };
  let last = null;
  dial.addEventListener('pointerdown', (e) => { grab(); goal = null; to(state.t, 0); last = angle(e); dial.setPointerCapture(e.pointerId); });
  dial.addEventListener('pointermove', (e) => {
    if (last === null) return;
    const a = angle(e); let d = a - last; if (d > 180) d -= 360; if (d < -180) d += 360;
    last = a; to(state.t + (d * (MAX - MIN)) / 270, 0);
  });
  for (const end of ['pointerup', 'pointercancel']) dial.addEventListener(end, () => { last = null; });
  dial.addEventListener('keydown', (e) => {
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 4, PageDown: -4 }[e.key];
    const at = { Home: MIN, End: MAX }[e.key];
    if (by === undefined && at === undefined) return;
    e.preventDefault(); aim(at ?? (goal ?? Math.round(state.t)) + by, .25);
  });
  box.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
    aim((goal ?? Math.round(state.t)) + +b.dataset.step, .7);
  }));

  // The house warms itself up once, unless the visitor gets to the dial first.
  const start = async () => {
    load();
    await Promise.race([Promise.all(lit.map(({ el }) => el.decode().catch(() => {}))), new Promise((ok) => setTimeout(ok, 4000))]);
    if (touched) return;
    if (calm) { state.t = 70; return show(); }
    // on a phone the house may be below the fold, so wait until it's on screen
    new IntersectionObserver((seen, io) => {
      if (!seen.some((e) => e.isIntersecting)) return;
      io.disconnect(); setTimeout(() => { if (!touched) to(70, 7, 'sine.inOut'); }, 900);
    }, { threshold: .6 }).observe(dial);
  };
  show();
  document.readyState === 'complete' ? start() : addEventListener('load', start);
})();

// The "airy" look: ribbons in the air from the vent. They lean toward the pointer, and the switch changes heat to cool.
(() => {
  const air = document.querySelector('.air'); if (!air) return;
  const strips = [...air.querySelectorAll('.rb')].map((el, i) => ({ el, x: +el.dataset.x, len: 215 + ((i * 67) % 120), ph: i * 1.7, speed: 1.9 + (i % 4) * .22 }));
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lean = -.28, aim = -.28, puff = 0;
  const draw = (t) => {
    lean += (aim - lean) * .04; puff *= .97;
    for (const r of strips) {
      const L = [], R = [], n = 16;
      for (let k = 0; k <= n; k++) {
        const u = k / n, wave = Math.sin(u * 5.2 - t * r.speed * (1 + puff * .5) + r.ph), len = r.len * (1 + puff * .18);
        const x = r.x + lean * len * u * (.5 + u * .7) + wave * (6 + 24 * u) * u, y = 92 + len * u * (1 - .05 * wave * u);
        const w = 6.5 + 3 * Math.cos(u * 5.2 - t * r.speed + r.ph + 1);      // narrower where the ribbon turns away
        L.push(`${(x - w).toFixed(1)} ${y.toFixed(1)}`); R.unshift(`${(x + w).toFixed(1)} ${y.toFixed(1)}`);
        if (k === n) R.unshift(`${x.toFixed(1)} ${(y - 11).toFixed(1)}`);    // notched end
      }
      r.el.setAttribute('d', `M${L.join('L')}L${R.join('L')}Z`);
    }
  };
  draw(1.3);
  let raf, seen = false;
  const loop = (ms) => { draw(ms / 1000); raf = requestAnimationFrame(loop); };
  if (!calm) {
    new IntersectionObserver(([e]) => { if (e.isIntersecting === seen) return; seen = e.isIntersecting; cancelAnimationFrame(raf); if (seen) raf = requestAnimationFrame(loop); }).observe(air);
    air.addEventListener('pointermove', (e) => { const b = air.querySelector('.vent').getBoundingClientRect(); aim = Math.max(-.6, Math.min(.35, (e.clientX - b.left - b.width / 2) / b.width * .7)); });
    air.addEventListener('pointerleave', () => { aim = -.28; });
  }

  const ask = air.querySelector('[data-ask]'), words = JSON.parse(ask.dataset.ask), btns = [...air.querySelectorAll('button[data-mode]')];
  const system = document.querySelector('[name=system]'), trouble = document.querySelector('[name=trouble]');
  const set = (m) => {
    air.dataset.mode = m; ask.textContent = words[m]; puff = 1;
    btns.forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === m));
    system.selectedIndex = m === 'heat' ? 0 : 1; trouble.selectedIndex = m === 'heat' ? 0 : 1;
  };
  btns.forEach((b) => b.addEventListener('click', () => set(b.dataset.mode)));
  const month = new Date().getMonth(); if (month > 3 && month < 9) set('cool');    // May to September starts on Cool

  // Live sign, always on Maryland time
  const sign = document.querySelector('.now'), days = JSON.parse(sign.dataset.hours), names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const clock = (h) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
  const tell = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    const d = names.indexOf(p.weekday), h = +p.hour + p.minute / 60, [a, b] = days[d], open = h >= a && h < b;
    sign.classList.toggle('open', open);
    sign.textContent = open ? `Open now, until ${clock(b)}.` : h < a ? `Closed right now. We open at ${clock(a)}.` : `Closed right now. We open tomorrow at ${clock(days[(d + 1) % 7][0])}.`;
    document.querySelectorAll('.week li').forEach((li) => {
      const today = +li.dataset.day === d; li.classList.toggle('today', today); li.querySelector('u')?.remove();
      if (today && h >= 6 && h <= 23) { const u = document.createElement('u'); u.style.left = (h - 6) / 17 * 100 + '%'; li.querySelector('.lane').append(u); }
    });
  };
  tell(); setInterval(tell, 60000);
})();
