{
// ---------- helpers ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = s => { s = Math.max(0, s || 0); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
const toSec = t => { if (!t) return undefined; const p = t.split(':').map(Number); return p.length === 2 ? p[0] * 60 + p[1] : p[0]; };
const store = { get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
let toastT;
const toast = msg => { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200); };

const ICON = {
  play: '<svg width="10" height="12" viewBox="0 0 10 12"><path d="M0 0l10 6-10 6z" fill="currentColor"/></svg>',
  pause: '<svg width="10" height="12" viewBox="0 0 10 12"><rect width="3" height="12" fill="currentColor"/><rect x="7" width="3" height="12" fill="currentColor"/></svg>',
};
const demo = { a: null, key: '', list: [] };

// default colours by instrument name, so the song file can skip them
const PALETTE = [[/vox|voc|sing|lead ?v/i, '#d98c86'], [/bgv|harm|back/i, '#c9a3b4'], [/gtr|guit/i, '#c9a46e'], [/bass/i, '#7f9fc4'],
  [/drum|kit|perc/i, '#a9a9a6'], [/key|piano|synth|organ|rhodes/i, '#a497c4'], [/sax|horn|trumpet|brass/i, '#7fb3a8'], [/string|violin|cello/i, '#9fb58a']];
const EXTRA = ['#7fb3a8', '#9fb58a', '#c4917a', '#86b0b8', '#b8ac80'];
const SINGER = /^(vox|bgv)$/;
const colourFor = (id, i) => (PALETTE.find(([re]) => re.test(id)) || [0, EXTRA[i % EXTRA.length]])[1];

// ---------- song file parser ----------
// See README.md for the format.
function parseSong(text, file, roster = []) {
  const song = { file, meta: {}, notes: [], tracks: [], instruments: roster.map(x => ({ ...x })), sections: [] };
  const inst = id => {
    let x = song.instruments.find(i => i.id === id);
    if (!x) { x = { id, name: id, color: colourFor(id, song.instruments.length) }; song.instruments.push(x); }
    return x;
  };
  let mode = 'meta', sec = null, active = null;
  const ensureSec = () => sec || (sec = { name: '', lines: [] }, song.sections.push(sec), sec);

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    if (/^instruments:?$/i.test(line)) { mode = 'inst'; continue; }

    const h = line.match(/^\[(.+?)\]\s*(\d+:\d{2}(?:\.\d+)?)?$/);
    if (h) {
      let name = h[1].replace(/:.*$/, '').trim();
      if (name === name.toUpperCase()) name = name.charAt(0) + name.slice(1).toLowerCase();
      mode = 'song'; sec = { name, t: toSec(h[2]), lines: [] }; song.sections.push(sec); continue;
    }

    if (mode === 'meta') {
      const m = line.match(/^([\w ]+):\s*(.*)$/);
      if (m) {
        const k = m[1].trim().toLowerCase();
        if (k === 'note' || k === 'notes') { if (m[2].trim()) song.notes.push(m[2].trim()); }
        else if (k === 'demo' || k === 'recording') {
          // "demo: file | label" can be repeated, one player per line
          const [f, label] = m[2].split('|').map(x => x.trim());
          if (f) song.tracks.push({ file: f, label: label || (k === 'demo' ? 'Demo' : 'Recording'), named: !!label });
        }
        else song.meta[k] = m[2];
      }
      continue;
    }
    if (mode === 'inst') {
      const [id, name, color, stem] = line.split('|').map(s => s.trim());
      const x = inst(id);
      if (name) x.name = name;
      if (color) x.color = color;
      if (stem) x.stem = stem;
      continue;
    }
    // song body
    if (line.startsWith('>')) {
      let s = line.slice(1).trim(), op = '=';
      if (s[0] === '+' || s[0] === '-') { op = s[0]; s = s.slice(1).trim(); }
      if (op === '=' || !active) active = new Map();
      for (const part of s.split('|').map(p => p.trim()).filter(Boolean)) {
        const i = part.indexOf(':');
        const id = (i < 0 ? part : part.slice(0, i)).trim();
        const desc = i < 0 ? '' : part.slice(i + 1).trim();
        // "all" = every instrument except the singers
        const ids = id === 'all' ? song.instruments.filter(x => !SINGER.test(x.id)).map(x => x.id) : [id];
        for (const k of ids) { inst(k); if (op === '-') active.delete(k); else active.set(k, k === id ? desc : ''); }
      }
      continue;
    }
    const m = line.replace(/\[([^\]]+)\]\(https?:[^)]*\)/g, '$1').match(/^(\d+:\d{2}(?:\.\d+)?)?\s*(.*)$/);
    const s = ensureSec();
    const t = m[1] ? toSec(m[1]) : (s.lines.length === 0 ? s.t : undefined);
    s.lines.push({ t, text: m[2], parts: active && new Map(active) });
  }

  // fill in missing times by spreading evenly between known ones
  const all = song.sections.flatMap(s => s.lines);
  let last = -1;
  all.forEach((l, i) => {
    if (l.t === undefined) return;
    if (last >= 0 && i - last > 1) {
      const a = all[last].t, step = (l.t - a) / (i - last);
      for (let k = last + 1; k < i; k++) { all[k].t = a + step * (k - last); all[k].guess = true; }
    }
    last = i;
  });
  song.lines = all;
  song.arranged = all.some(l => l.parts);
  song.tags = (song.meta.tags || '').split(',').map(t => t.trim()).filter(Boolean);
  song.cover = !!song.meta.artist && !/^original$/i.test(song.meta.artist);
  song.id = file.replace(/\.txt$/, '');
  song.title = song.meta.title || song.id;
  return song;
}

// ---------- audio: all stems in sync with Web Audio ----------
const mix = {
  ctx: null, buffers: new Map(), gains: new Map(), sources: [], startAt: 0, offset: 0, from: 0, playing: false,
  mute: new Set(), solo: new Set(), dur: 0, token: 0,
  ac() { return this.ctx || (this.ctx = new (window.AudioContext || window.webkitAudioContext)()); },
  async load(song) {
    this.stop(); this.offset = 0; this.buffers.clear(); this.gains.clear(); this.mute.clear(); this.solo.clear(); this.dur = 0;
    const tok = ++this.token, base = 'stems/' + (song.meta.stems || song.id).replace(/\/$/, '') + '/';
    const list = song.instruments.filter(i => i.stem);
    let done = 0;
    $('loadmsg').textContent = list.length ? `Loading stems 0/${list.length}` : '';
    await Promise.all(list.map(async i => {
      try {
        const r = await fetch(base + i.stem);
        if (!r.ok) throw new Error(r.status);
        const buf = await this.ac().decodeAudioData(await r.arrayBuffer());
        if (tok !== this.token) return;
        this.buffers.set(i.id, buf);
        const g = this.ac().createGain(); g.connect(this.ac().destination); this.gains.set(i.id, g);
        this.dur = Math.max(this.dur, buf.duration);
      } catch (e) { i.missing = true; console.warn('stem failed', i.stem, e); }
      if (tok === this.token) $('loadmsg').textContent = `Loading stems ${++done}/${list.length}`;
    }));
    if (tok !== this.token) return;
    $('loadmsg').textContent = list.length && !this.buffers.size ? 'Stems not found — check the stems folder' : '';
    this.apply();
  },
  has(id) { return this.buffers.has(id); },
  apply() {
    for (const [id, g] of this.gains) g.gain.value = (this.solo.size ? this.solo.has(id) : !this.mute.has(id)) ? 1 : 0;
    ui.syncMix();
  },
  pos() { return this.playing ? Math.max(this.from, this.ac().currentTime - this.startAt) : this.offset; },
  async play(from = this.pos()) {
    if (!this.buffers.size) { toast('No stems loaded for this song'); return; }
    this.stopSources();
    demo.a?.pause();
    const ctx = this.ac();
    if (ctx.state !== 'running') { try { await ctx.resume(); } catch {} }
    this.stopSources();
    from = Math.min(Math.max(0, from), this.dur);
    this.from = from;
    for (const [id, buf] of this.buffers) {
      const s = ctx.createBufferSource(); s.buffer = buf; s.connect(this.gains.get(id));
      if (from < buf.duration) s.start(ctx.currentTime + 0.03, from);
      this.sources.push(s);
    }
    this.startAt = ctx.currentTime + 0.03 - from; this.playing = true; ui.tick();
  },
  pause() { if (!this.playing) return; this.offset = this.pos(); this.stopSources(); this.playing = false; ui.tick(); },
  stop() { this.stopSources(); this.playing = false; },
  stopSources() { for (const s of this.sources) { try { s.stop(); } catch {} } this.sources = []; },
  seek(t) { this.offset = t; if (this.playing) this.play(t); else ui.tick(); },
};

// ---------- UI ----------
let setlist = [], songs = new Map(), current = null;
const band = { roster: [] };

const ui = {
  syncMix() {
    document.querySelectorAll('.chip').forEach(c => {
      const id = c.dataset.id;
      c.querySelector('.m').setAttribute('aria-pressed', mix.mute.has(id));
      c.querySelector('.s').setAttribute('aria-pressed', mix.solo.has(id));
      c.classList.toggle('nostem', !mix.has(id));
      c.classList.toggle('muted', mix.solo.size ? !mix.solo.has(id) : mix.mute.has(id));
    });
    document.querySelectorAll('.bar,.lanes button').forEach(b => {
      b.classList.toggle('stem', mix.has(b.dataset.id));
      b.classList.toggle('playing', mix.solo.size === 1 && mix.solo.has(b.dataset.id));
    });
    $('view').classList.toggle('has-audio', mix.buffers.size > 0);
    const ind = $('solo-ind');
    if (mix.solo.size && current) {
      const names = current.instruments.filter(i => mix.solo.has(i.id));
      ind.hidden = false;
      ind.textContent = names.map(i => i.name).join(', ') + ' solo  ×';
    } else ind.hidden = true;
  },
  tick() {
    const p = mix.pos();
    if (mix.playing && p >= mix.dur) { mix.pause(); mix.offset = 0; }
    $('play').innerHTML = mix.playing ? ICON.pause : ICON.play;
    $('play').setAttribute('aria-label', mix.playing ? 'Pause' : 'Play');
    $('clock').textContent = fmt(p) + ' / ' + fmt(mix.dur);
    $('seek').max = mix.dur || 100;
    if (!ui.dragging) $('seek').value = p;
    if (current) {
      let idx = -1;
      current.lines.forEach((l, i) => { if (l.t !== undefined && l.t <= p + 0.05) idx = i; });
      if (idx !== ui.nowIdx) {
        document.querySelector('.ln.now')?.classList.remove('now');
        const el = document.querySelector(`.ln[data-i="${idx}"]`);
        if (el && (mix.playing || p > 0)) {
          el.classList.add('now');
          if (mix.playing && $('follow').checked) el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        }
        ui.nowIdx = idx;
      }
    }
    if (mix.playing) requestAnimationFrame(ui.tick);
  },
};

function renderList() {
  document.title = band.title || 'Setlist';
  $('songnav').hidden = true; $('transport').hidden = true;
  const covers = setlist.filter(x => x.cover).length;
  $('view').innerHTML = `
    <div class="list-head">
      ${band.subtitle ? `<p class="eyebrow">${esc(band.subtitle)}</p>` : ''}
      <h1>${esc(band.title || 'Setlist')}</h1>
      <p class="sub">${setlist.length} song${setlist.length === 1 ? '' : 's'}${covers ? ` · ${setlist.length - covers} originals, ${covers} covers` : ''}</p>
    </div>
    <div class="cols"><span>Song</span><span>Key</span></div>
    <ol class="setlist">${setlist.map((x, i) => `
      <li><a href="#${esc(x.id)}">
        <span class="num">${i + 1}</span>
        <span class="tt"><span class="st">${esc(x.title)}</span>${x.cover ? `<span class="meta">${esc(x.meta.artist)}</span>` : ''}
          ${[...x.tags, !x.cover && 'Original'].filter(Boolean).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</span>
        <span class="key">${esc(x.meta.key || '')}</span>
      </a></li>`).join('')}
    </ol>`;
}

function renderSong(song) {
  current = song; ui.nowIdx = null;
  document.title = song.title + ' · ' + (band.short || band.title || 'Setlist');
  const idx = setlist.indexOf(song);
  $('songnav').hidden = false; $('transport').hidden = !song.instruments.some(i => i.stem);
  const prev = setlist[idx - 1], next = setlist[idx + 1];
  $('prev').href = prev ? '#' + prev.id : '#'; $('prev').setAttribute('aria-disabled', !prev);
  $('next').href = next ? '#' + next.id : '#'; $('next').setAttribute('aria-disabled', !next);
  const me = '';
  const n = song.instruments.length;
  let li = 0, was = new Map();

  $('view').innerHTML = `
    <div class="song-head">
      <div class="title-row">
        <span class="big" aria-label="Song ${idx + 1} of ${setlist.length}">${String(idx + 1).padStart(2, '0')}</span>
        <div>
          <h1>${esc(song.title)}</h1>
          <div class="facts">${[song.cover ? song.meta.artist : 'Original', ...song.tags, song.meta.bpm && song.meta.bpm + ' bpm', song.meta.time, song.meta.length].filter(Boolean).map(esc).join('  ·  ')}</div>
        </div>
      </div>
      ${song.tracks.map(t => `<div class="demo${t.named ? ' named' : ''}">
        <button class="dplay" aria-label="Play ${esc(t.label)}">${ICON.play}</button>
        <span class="dl">${esc(t.label)}</span>
        <input class="dseek" type="range" min="0" max="100" step="0.1" value="0" aria-label="Seek ${esc(t.label)}">
        <span class="dtime">0:00</span>
      </div>`).join('')}
      ${(() => {
        const rk = song.meta['recording key'], k = song.meta.key;
        const list = [...(rk && k && rk !== k ? [`The ${(song.tracks[0]?.label || 'Recording').toLowerCase()} is in ${rk}. We play it in ${k}.`] : []), ...song.notes];
        return list.length ? `<div class="notes"><h2>Notes</h2><ul>${list.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>` : '';
      })()}
    </div>
    <div class="legend"${song.arranged ? '' : ' hidden'}>${song.instruments.map(i => `
      <span class="chip" data-id="${esc(i.id)}" style="--c:${esc(i.color)}">
        <span class="nm">${esc(i.name)}</span>
        <button class="m" data-act="mute" aria-pressed="false" title="Mute ${esc(i.name)}">M</button>
        <button class="s" data-act="solo" aria-pressed="false" title="Solo ${esc(i.name)}">S</button>
      </span>`).join('')}
    </div>
    ${song.sections.map(sec => {
      return `<section class="sec${song.arranged ? '' : ' plain'}">
        ${sec.name ? `<button class="sec-h" data-t="${sec.lines[0]?.t ?? ''}"><b>${esc(sec.name)}</b><span>${sec.lines[0]?.t !== undefined ? fmt(sec.lines[0].t) : ''}</span></button>` : ''}
        ${sec.lines.length || !song.lines.length ? '' : '<p class="empty">—</p>'}
        ${sec.lines.map(l => {
          const i = li++, P = l.parts || new Map();
          // note only what changed since the previous line: who came in, what changed, who dropped out
          const tag = (x, cls, txt) => `<button class="bar${cls}${me && x.id !== me ? ' dimmed' : ''}" data-id="${esc(x.id)}" style="--c:${esc(x.color)}"><b>${esc(x.name)}</b>${txt ? `<span>${esc(txt)}</span>` : ''}</button>`;
          const ins = song.instruments.filter(x => P.has(x.id) && (!was.has(x.id) || was.get(x.id) !== P.get(x.id) || x.id === me));
          const outs = song.instruments.filter(x => was.has(x.id) && !P.has(x.id));
          // the whole band (not counting singers) coming in together reads as "All in"
          const players = song.instruments.filter(x => !SINGER.test(x.id));
          const allIn = players.length > 1 && players.every(x => P.has(x.id) && !P.get(x.id)) && ins.filter(x => !SINGER.test(x.id)).length > 1;
          const bars = (allIn ? '<span class="bar all"><b>All in</b></span>' + ins.filter(x => SINGER.test(x.id)).map(x => tag(x, '', P.get(x.id))).join('')
            : ins.map(x => tag(x, '', P.get(x.id))).join('')) + outs.map(x => tag(x, ' out', 'out')).join('');
          was = P;
          const instr = /^\(.*\)$/.test(l.text) || !l.text;
          return `<div class="ln" data-i="${i}" style="--n:${n};--lanes:${n * 12 - 4}px">
            <div class="lanes">${l.parts ? song.instruments.map(x => `<button class="${P.has(x.id) ? 'on' : ''}" data-id="${esc(x.id)}" style="--c:${esc(x.color)}" title="${esc(x.name)}${P.has(x.id) ? ': ' + esc(P.get(x.id) || 'playing') : ' (out)'}" ${P.has(x.id) ? '' : 'tabindex="-1"'}></button>`).join('') : ''}</div>
            <div class="body">
              ${bars ? `<div class="bars">${bars}</div>` : ''}
              <button class="ly${instr ? ' inst' : ''}">${esc(l.text || '(instrumental)')}${l.t !== undefined && !l.guess ? `<small>${fmt(l.t)}</small>` : ''}</button>
            </div></div>`;
        }).join('')}
      </section>`;
    }).join('')}`;
  setupDemo(song);
  mix.load(song).then(() => ui.tick());
  ui.tick();
  scrollTo(0, 0);
}

// ---------- events ----------
const lineTime = el => { const i = +el.closest('.ln')?.dataset.i; return current?.lines[i]?.t ?? 0; };

$('view').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || !current) return;
  const chip = b.closest('.chip');
  if (chip) {
    const id = chip.dataset.id, set = b.dataset.act === 'mute' ? mix.mute : mix.solo;
    set.has(id) ? set.delete(id) : set.add(id);
    mix.apply(); return;
  }
  if (!mix.buffers.size) return;
  if (b.classList.contains('sec-h')) { mix.solo.clear(); mix.apply(); mix.play(+b.dataset.t || 0); return; }
  if (b.classList.contains('ly')) { mix.solo.clear(); mix.apply(); mix.play(lineTime(b)); return; }
  const id = b.dataset.id;
  if (id && (b.classList.contains('bar') || b.classList.contains('on'))) {
    if (!mix.has(id)) { if (mix.buffers.size) toast(`No stem for ${current.instruments.find(i => i.id === id).name} yet`); return; }
    // same instrument already soloed and playing → pause
    if (mix.playing && mix.solo.size === 1 && mix.solo.has(id)) { mix.pause(); return; }
    mix.solo = new Set([id]); mix.apply(); mix.play(lineTime(b));
  }
});

$('play').onclick = () => mix.playing ? mix.pause() : mix.play();
$('solo-ind').onclick = () => { mix.solo.clear(); mix.apply(); };
$('seek').addEventListener('input', () => { ui.dragging = true; $('clock').textContent = fmt(+$('seek').value) + ' / ' + fmt(mix.dur); });
$('seek').addEventListener('change', () => { ui.dragging = false; mix.seek(+$('seek').value); });
$('follow').checked = store.get('follow', '1') === '1';
$('follow').addEventListener('change', () => store.set('follow', $('follow').checked ? '1' : '0'));
addEventListener('keydown', e => {
  if (!current || e.target.closest('input,select,textarea')) return;
  if (e.code === 'Space') { e.preventDefault(); if (!mix.buffers.size && demo.a) demo.toggle(); else mix.playing ? mix.pause() : mix.play(); }
});

// full-song players at the top of a song, one per "demo:" or "recording:" line
function setupDemo(song) {
  const dir = 'stems/' + (song.meta.stems || song.id).replace(/\/$/, '') + '/';
  const key = song.tracks.map(t => dir + t.file).join('|');
  if (demo.key !== key) {
    demo.a?.pause();
    demo.list = song.tracks.map(t => { const a = new Audio(dir + t.file); a.preload = 'metadata'; return a; });
    demo.a = demo.list[0] || null; // the one the space bar controls: last played, else the first
    demo.key = key;
  }
  const toggle = a => {
    if (!a.paused) { a.pause(); return; }
    mix.pause();
    demo.list.forEach(o => { if (o !== a) o.pause(); });
    demo.a = a;
    a.play().catch(() => toast("Couldn't play this recording"));
  };
  demo.toggle = () => toggle(demo.a);
  document.querySelectorAll('.demo').forEach((el, n) => {
    const a = demo.list[n], label = song.tracks[n].label;
    const btn = el.querySelector('.dplay'), seek = el.querySelector('.dseek'), tm = el.querySelector('.dtime');
    let drag = false;
    const icon = () => { btn.innerHTML = a.paused ? ICON.play : ICON.pause; btn.setAttribute('aria-label', (a.paused ? 'Play ' : 'Pause ') + label); };
    const upd = () => { seek.max = a.duration || 100; if (!drag) seek.value = a.currentTime; tm.textContent = fmt(drag ? +seek.value : a.currentTime) + ' / ' + fmt(a.duration || 0); };
    a.onloadedmetadata = upd; a.ontimeupdate = upd; a.onplay = a.onpause = a.onended = icon;
    a.onerror = () => { tm.textContent = 'Not found'; };
    btn.onclick = () => toggle(a);
    seek.oninput = () => { drag = true; upd(); };
    seek.onchange = () => { drag = false; a.currentTime = +seek.value; };
    icon(); upd();
  });
}

// re-draw the sheet without reloading stems (used when "My part" changes)
function renderSongKeepAudio() {
  const load = mix.load; mix.load = () => Promise.resolve();
  const y = scrollY; renderSong(current); mix.load = load; scrollTo(0, y); mix.apply(); ui.nowIdx = null; ui.tick();
}

function route() {
  const id = decodeURIComponent(location.hash.slice(1));
  const song = songs.get(id);
  if (song) { if (song !== current) { mix.stop(); renderSong(song); } }
  else { mix.stop(); mix.token++; demo.a?.pause(); current = null; renderList(); }
}
addEventListener('hashchange', route);

// ---------- boot ----------
(async () => {
  try {
    const r = await fetch('songs/setlist.txt', { cache: 'no-cache' });
    if (!r.ok) throw new Error('setlist.txt ' + r.status);
    const files = [];
    let mode = 'meta';
    for (const raw of (await r.text()).split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('//')) continue;
      if (/^band:?$/i.test(line)) { mode = 'band'; continue; }
      if (/^songs:?$/i.test(line)) { mode = 'songs'; continue; }
      if (/\.txt$/.test(line)) { files.push(line); continue; }
      if (mode === 'band') {
        const [id, name, color, stem] = line.split('|').map(x => x.trim());
        band.roster.push({ id, name: name || id, color: color || colourFor(id, band.roster.length), ...(stem ? { stem } : {}) });
      } else if (mode === 'meta') {
        const m = line.match(/^([\w ]+):\s*(.*)$/);
        if (m) band[m[1].trim().toLowerCase()] = m[2];
      }
    }
    const texts = await Promise.all(files.map(f => fetch('songs/' + f, { cache: 'no-cache' }).then(r => r.ok ? r.text() : Promise.reject(new Error(f + ' ' + r.status)))));
    setlist = texts.map((t, i) => parseSong(t, files[i], band.roster));
    songs = new Map(setlist.map(s => [s.id, s]));
    route();
  } catch (e) {
    $('view').innerHTML = `<p class="note">Couldn't load the setlist (${esc(e.message)}). If you opened index.html straight from disk, run a local server instead — see README.md.</p>`;
  }
})();
}
