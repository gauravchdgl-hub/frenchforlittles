// French for Littles – website interactions
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // headline words slide up one by one
  $$('[data-split]').forEach(el => {
    el.innerHTML = el.textContent.trim().split(/\s+/)
      .map((w, i) => `<span class="word"><i style="--i:${i}">${w}</i></span>`).join(' ');
  });
  requestAnimationFrame(() => setTimeout(() => document.body.classList.add('ready'), 60));

  // reveal on scroll (cards in the same grid get a stagger)
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    $$('.seat-dots', e.target).forEach(d => d.classList.add('show'));
    io.unobserve(e.target);
  }), { threshold: .12 });
  $$('[data-reveal]').forEach(el => {
    const sibs = [...el.parentElement.children].filter(x => x.hasAttribute('data-reveal'));
    el.style.setProperty('--delay', `${Math.max(sibs.indexOf(el), 0) * 110}ms`);
    io.observe(el);
  });
  const dotIo = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && e.target.classList.add('show')));
  $$('.seat-dots').forEach(d => dotIo.observe(d));

  // sticky header shadow
  const header = $('#siteHeader');
  const onScroll = () => header && header.classList.toggle('scrolled', scrollY > 10);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // mobile menu
  const toggle = $('#menuToggle'), nav = $('#mainNav');
  if (toggle) toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', open);
    document.body.style.overflow = open ? 'hidden' : '';
  });

  // toasts
  $$('.toast:not(.static)').forEach(t => {
    const close = () => { t.classList.add('hide'); setTimeout(() => t.remove(), 400); };
    const b = $('.toast-close', t); if (b) b.onclick = close;
    setTimeout(close, 6000);
  });

  // confirm buttons
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-confirm]');
    if (b && !confirm(b.dataset.confirm)) e.preventDefault();
  });

  // auto submit filter selects
  $$('[data-autosubmit]').forEach(s => s.addEventListener('change', () => s.form.submit()));

  // ----- class page booking widget -----
  const list = $('#sessionList');
  if (list) {
    const filters = { location: '', term: '' };
    const options = $$('.session-option', list);
    const input = $('#sessionId'), btn = $('#bookBtn'), summary = $('#bookingSummary'), price = $('#bookingPrice');
    const title = summary ? summary.querySelector('b').textContent : '';

    const apply = () => options.forEach(o => {
      const hide = (filters.location && o.dataset.location !== filters.location) || (filters.term && o.dataset.term !== filters.term);
      o.classList.toggle('hidden', hide);
      const note = o.nextElementSibling;
      if (note && note.classList.contains('option-note')) note.style.display = hide ? 'none' : '';
    });
    $$('[data-filter]').forEach(row => row.addEventListener('click', e => {
      const chip = e.target.closest('.chip'); if (!chip) return;
      $$('.chip', row).forEach(c => c.classList.toggle('active', c === chip));
      filters[row.dataset.filter] = chip.dataset.value;
      apply();
    }));

    const pick = opt => {
      if (!opt) return;
      const [where, when] = opt.dataset.summary.split('|');
      if (summary) summary.innerHTML = `<b>${title}</b><br>📍 ${where}<br>📅 ${when}`;
      if (price) price.textContent = '$' + Number(opt.dataset.price).toFixed(2);
      if (input) input.value = opt.querySelector('input').value;
      if (btn) btn.disabled = false;
    };
    list.addEventListener('change', e => pick(e.target.closest('.session-option')));
    const pre = $('input:checked', list);
    if (pre) { pick(pre.closest('.session-option')); pre.closest('.session-option').scrollIntoView({ block: 'center' }); }
  }

  // countdown to booking close
  $$('[data-countdown]').forEach(el => {
    const end = new Date(el.dataset.countdown + 'T23:59:59');
    const b = $('b', el);
    const tick = () => {
      const ms = end - Date.now();
      if (ms <= 0) { el.remove(); return; }
      const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60;
      b.textContent = `${d} days ${h} hrs ${m} min`;
    };
    tick(); setInterval(tick, 30000);
  });

  // cart seat hold timers
  $$('.hold-timer').forEach(el => {
    const until = new Date(el.dataset.until);
    const tick = () => {
      const s = Math.max(0, Math.floor((until - Date.now()) / 1000));
      el.textContent = s ? `Seat held · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Hold expired – refresh';
      el.className = 'pill hold-timer ' + (s > 180 ? 'green' : s ? 'orange' : 'red');
    };
    tick(); setInterval(tick, 1000);
  });

  // parent dashboard tabs (no reload)
  $$('[data-tab]').forEach(a => a.addEventListener('click', e => {
    const panel = $('#tab-' + a.dataset.tab); if (!panel) return;
    e.preventDefault();
    $$('.dash-panel').forEach(p => p.classList.toggle('show', p === panel));
    $$('.dash-nav [data-tab]').forEach(x => x.classList.toggle('active', x.dataset.tab === a.dataset.tab));
    history.replaceState(null, '', '?tab=' + a.dataset.tab);
  }));

  // confetti on booking success
  if (document.body.classList.contains('confetti-page') && !reduce) {
    const colors = ['#ea4b3c', '#bcd5e8', '#fef1d6', '#1f2a5a', '#f6a6b5', '#ffd25e'];
    for (let i = 0; i < 80; i++) {
      const c = document.createElement('i');
      c.className = 'confetti-piece';
      c.style.cssText = `left:${Math.random() * 100}vw;background:${colors[i % colors.length]};--x:${(Math.random() - .5) * 200}px;animation-delay:${Math.random() * .8}s;border-radius:${i % 3 ? 2 : 50}%`;
      document.body.appendChild(c);
      setTimeout(() => c.remove(), 4200);
    }
  }

  // gentle parallax on decorations (desktop)
  if (!reduce && matchMedia('(hover:hover)').matches) {
    const decos = $$('.deco, .hero-star, .banner-deco, .hero-butterfly');
    addEventListener('pointermove', e => {
      const x = e.clientX / innerWidth - .5, y = e.clientY / innerHeight - .5;
      decos.forEach((d, i) => { d.style.translate = `${x * (10 + i * 4)}px ${y * (10 + i * 4)}px`; });
    }, { passive: true });
  }
})();

// ----- chatbot -----
(() => {
  const panel = document.getElementById('chatPanel');
  if (!panel) return;
  const body = document.getElementById('chatBody'), form = document.getElementById('chatForm'), input = document.getElementById('chatInput');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const add = (cls, html) => { const d = document.createElement('div'); d.className = 'msg ' + cls; d.innerHTML = html; body.appendChild(d); body.scrollTop = body.scrollHeight; return d; };
  const toggle = open => { panel.hidden = !open; if (open) input.focus(); };
  document.getElementById('chatOpen').onclick = () => toggle(panel.hidden);
  document.getElementById('chatClose').onclick = () => toggle(false);
  async function ask(text) {
    if (!text.trim()) return;
    add('me', esc(text)); input.value = '';
    const typing = add('bot typing', '<i></i><i></i><i></i>');
    try {
      const r = await fetch('/api/v1/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: text }) });
      const j = await r.json();
      typing.remove();
      add('bot', esc(j.reply || j.error).replace(/\n/g, '<br>') + (j.links && j.links.length ? '<div class="chat-links">' + j.links.map(l => `<a href="${esc(l.url)}">${esc(l.text)} →</a>`).join('') + '</div>' : ''));
    } catch (e) { typing.remove(); add('bot', 'Sorry, something went wrong. Please use the contact form.'); }
  }
  form.addEventListener('submit', e => { e.preventDefault(); ask(input.value); });
  body.addEventListener('click', e => { if (e.target.closest('.chat-quick button')) ask(e.target.textContent); });
})();
