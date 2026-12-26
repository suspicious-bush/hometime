/* HomeTime screen: connects the map, controls and lists to engine.js. */
{
  const $ = id => document.getElementById(id), MIN = 60;
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const clock = s => new Date(2000, 0, 1, 0, 0, Math.floor(s / 60) * 60).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const roundUp = s => Math.ceil(s / 60) * 60;
  const tidy = n => n.replace(/[\s-]+[01](-\d)?$/, '').replace(/\s*\+\s*/g, ' & ').toLowerCase().replace(/(^|[\s&.\/-])[a-z]/g, m => m.toUpperCase());

  const START = {
    mode: 'club', planned: 17.75 * 3600, homeBy: 19.25 * 3600, walk: 15, pack: 5, spare: 5, shift: 30, begin: 16.25 * 3600, least: 60, example: true,
    club: { lat: 35.02648, lon: -85.31099 },
    // Picked by repeatedly choosing the bus stop farthest from those already chosen, not by result.
    homes: [[35.0767, -85.12735], [35.13836, -85.24692], [35.00849, -85.20691], [35.07037, -85.24634],
      [35.03252, -85.15423], [35.07439, -85.30838], [35.07352, -85.18836], [34.9841, -85.28679]].map(([lat, lon]) => ({ lat, lon })),
    me: { lat: 35.03252, lon: -85.15423 }, place: { lat: 35.02648, lon: -85.31099 }
  };
  const CHATTANOOGA_LABELS = [['Downtown', 35.050, -85.309], ['Hixson', 35.128, -85.243], ['East Ridge', 34.997, -85.235], ['Hamilton Place', 35.040, -85.155], ['St. Elmo', 35.004, -85.330]];
  const LONDON_START = { ...START, homeBy: 18.5 * 3600,
    club: { lat: 51.4927, lon: -0.2238 },
    homes: [[51.492,-.268],[51.513,-.302],[51.477,-.202],[51.465,-.216],[51.455,-.194],[51.494,-.143],[51.531,-.177],[51.514,-.194]].map(([lat,lon])=>({lat,lon})),
    me: {lat:51.513,lon:-.302}, place: {lat:51.4927,lon:-.2238} };
  const LONDON_LABELS = [['Ealing',51.516,-.30],['Chiswick',51.492,-.269],['Hammersmith',51.502,-.225],['Fulham',51.479,-.206],['Putney',51.462,-.225],['Wandsworth',51.448,-.189],['Kensington',51.502,-.179],['Chelsea',51.481,-.159],['Paddington',51.524,-.177],['Westminster',51.503,-.13],['Marylebone',51.534,-.15],['Acton',51.523,-.265]];
  const KEY = 'hometime-3';
  const fresh = c => structuredClone(c === 'london' ? LONDON_START : START);
  let city = 'london', state = fresh(city), net, squares, segments, tool = 'home', files = null, custom = false, playing = 0, rows = [], best = null;
  let view = { zoom: 1, x: 0, y: 0 };
  try { const s = JSON.parse(sessionStorage.getItem(KEY)); if (s && ['london','chattanooga'].includes(s.city)) { city=s.city; state={...fresh(city),...s.state}; } } catch {}
  const save = () => { if (!custom) try { sessionStorage.setItem(KEY, JSON.stringify({city,state})); } catch {} };

  function useFeed(feed) {
    net = Engine.buildNetwork(feed);
    const seen = new Set(); segments = [];
    for (const t of feed.trips) for (let i = 1; i < t.stops.length; i++) {
      const a = Math.min(t.stops[i - 1], t.stops[i]), b = Math.max(t.stops[i - 1], t.stops[i]), k = a * 1e6 + b;
      if (!seen.has(k)) { seen.add(k); segments.push([a, b]); }
    }
    makeSquares(); view = { zoom: 1, x: 0, y: 0 };
  }
  const makeSquares = () => { squares = Engine.makeSquares(net, net.stops.length > 5000 ? 700 : 300, state.walk * MIN); };
  const options = () => ({ venue: state.club, homes: state.homes, packUp: state.pack * MIN, spare: state.spare * MIN, maxWalk: state.walk * MIN, homeBy: state.homeBy });

  /* ---------- working out the answers ---------- */
  let results = { lit: [], homes: [], area: 0 };
  function calculate() {
    if (state.mode === 'club') {
      const scan = Engine.goingHome(net, state.club, state.planned + state.pack * MIN, state.walk * MIN);
      const late = Engine.goingHome(net, state.club, state.planned + (state.pack + state.spare) * MIN, state.walk * MIN);
      const lit = squares.map(q => Engine.glow(state.homeBy - Engine.arriveAt(net, late, q, q.near).time, 5400));
      results = { lit, area: lit.filter(x => x >= 0).length / squares.length,
        homes: state.homes.map(h => ({ ...h, safe: Engine.arriveAt(net, late, h).time <= state.homeBy, time: Engine.arriveAt(net, scan, h).time, trip: Engine.journey(net, scan, h) })), door: Engine.doorTime(net, options(), state.planned) };
    } else {
      const scan = Engine.latestLeave(net, state.me, state.homeBy, state.walk * MIN);
      const lit = squares.map(q => Engine.glow(Engine.leaveBy(net, scan, q, q.near) - state.planned, 7200));
      results = { lit, area: lit.filter(x => x >= 0).length / squares.length, homes: [], leave: Engine.leaveBy(net, scan, state.place) };
    }
  }
  function compare() {
    if (state.mode !== 'club') return;
    const useArea = !state.homes.length, o = { ...options(), squares: useArea ? squares : null };
    rows = Engine.compareFinishTimes(net, o, state.planned - 3600, state.planned + 3600, 300);
    best = Engine.recommend(rows, state.planned, state.shift * MIN, useArea, state.begin + state.least * MIN);
  }

  /* ---------- words, bars and lists ---------- */
  const near = p => { let b = null, d = Infinity; for (const s of net.stops) { const m = Engine.metres(p.lat, p.lon, s.lat, s.lon); if (m < d) { d = m; b = s; } } return tidy(b.name); };
  const pct = x => Math.round(x * 100) + '%';
  function showAnswer() {
    const club = state.mode === 'club', n = state.homes.length;
    $('finishLabel').textContent = club ? 'Club finishes at' : 'Time now';
    $('finishOut').textContent = clock(state.planned); $('finish').value = state.planned / 60;
    $('finish').setAttribute('aria-valuetext', clock(state.planned));
    if (club) {
      const home = results.homes.filter(h => h.safe).length, door = results.door;
      $('answer').textContent = n ? `${home} of ${n} members can be home by ${clock(state.homeBy)}` : `${pct(results.area)} of the bus area can be home by ${clock(state.homeBy)}`;
      
    const withoutDelay = results.homes.filter(h => h.time <= state.homeBy).length;
    const affected = withoutDelay - home;
    $('answerMore').textContent = n ? `Without extra delay: ${withoutDelay}/${n}. With a ${state.spare}-minute delay: ${home}/${n}. Students affected: ${affected}.` : 'Add homes to compare delays.';
    } else {
      const l = results.leave;
      $('answer').textContent = l < 0 ? 'No journey found in the loaded timetable' : l < state.planned ? `Too late. You had to leave by ${clock(l)}` : `Leave by ${clock(l)}`;
      $('answerMore').textContent = `To get from near ${near(state.place)} to near ${near(state.me)} by ${clock(state.homeBy)}. ${pct(results.area)} of the area near bus stops still has a way home.`;
    }
  }
  function showCompare() {
    $('clubOnly').hidden = state.mode !== 'club';
    if (state.mode !== 'club') { $('advice').innerHTML = ''; return; }
    const useArea = !state.homes.length, value = r => useArea ? r.area : r.home, now = rows.find(r => r.finish === state.planned);
    const gain = useArea ? best.area - now.area >= .02 : best.home > now.home, show = r => useArea ? pct(r.area) : r.home + ' of ' + state.homes.length;
    const move = Math.abs(best.finish - state.planned) / 60, way = best.finish < state.planned ? 'earlier' : 'later';
    $('advice').innerHTML = gain
      ? `<p><strong>Finish ${move} minutes ${way}, at ${esc(clock(best.finish))}, and ${esc(show(best))} can be home in time.</strong></p><button class="main" id="apply">Use ${esc(clock(best.finish))}</button>`
      : `<p>No allowed finish time within ${state.shift} minutes gets more people home.</p>`;
    if (gain) $('apply').onclick = () => { applied = { from: now, clock: state.planned }; state.planned = best.finish; update(true); };
    const top = Math.max(...rows.map(value), useArea ? .01 : 1);
    $('barsTitle').textContent = useArea ? 'Area that can get home, by finish time' : 'Members home, by finish time';
    $('bars').innerHTML = rows.map((r, i) => `<div data-t="${r.finish}" class="${r.finish === state.planned ? 'now' : gain && r === best ? 'best' : ''}" title="${esc(clock(r.finish))}: ${esc(show(r))}">` +
      (r.finish === state.planned || (gain && r === best) ? `<b>${useArea ? pct(r.area) : r.home}</b>` : '') + `<i style="height:${value(r) / top * 82}%"></i>${i % 6 === 0 && i ? i < 24 ? `<span>${esc(clock(r.finish))}</span>` : '' : ''}</div>`).join('');
    $('exampleNote').hidden = !state.example; $('clear').hidden = !state.homes.length;
    $('members').innerHTML = results.homes.map((h, i) => {
      const ok = h.safe, tight = !ok && h.time <= state.homeBy, some = h.time < Engine.INF;
      const steps = !h.trip ? '' : `<details><summary>Show the journey</summary><ol>${h.trip.legs.map(l => `<li>${esc(clock(l.dep))}: route ${esc(l.route)} from ${esc(tidy(net.stops[l.from].name))}, off at ${esc(tidy(net.stops[l.to].name))} at ${esc(clock(roundUp(l.arr)))}</li>`).join('') || '<li>Walk all the way</li>'}</ol></details>`;
      return `<li><div class="who ${ok ? '' : 'no'}"><b>${i + 1}</b><div>Near ${esc(near(h))}<small>${ok ? 'Home in time' : tight ? `Too tight. A ${state.spare}-minute delay would strand them` : some ? 'Home too late' : 'No journey found in this timetable.'}</small></div><strong>${some ? esc(clock(roundUp(h.time))) : ''}</strong><button data-x="${i}" aria-label="Remove home ${i + 1}">×</button></div>${steps}</li>`;
    }).join('') || '<li>No homes yet. Tap the map to add one.</li>';
    message(now);
  }
  let applied = null;
  function message(now) {
    const n = state.homes.length, was = applied && applied.clock !== state.planned ? applied : null;
    if (!n) { $('message').textContent = `We finish at ${clock(state.planned)}. Please check your bus home before you come.`; return; }
    const lift = results.homes.filter(h => !h.safe).length;
    $('message').textContent = `Our club will finish at ${clock(state.planned)}` + (was ? ` instead of ${clock(was.clock)}` : '') +
      `. On the scheduled buses, ${now.home} of ${n} of us can be home by ${clock(state.homeBy)}` + (was && was.from.home < now.home ? `, up from ${was.from.home}` : '') + '.' +
      (lift ? ` ${lift === 1 ? 'One person' : lift + ' people'} would still need another travel plan; please check the full network.` : '');
  }
  function showTools() {
    const t = state.mode === 'club' ? [['home', 'Add a home'], ['club', 'Move the club']] : [['place', 'Choose where I am'], ['me', 'Move my home']];
    if (!t.some(x => x[0] === tool)) tool = t[0][0];
    $('tools').innerHTML = t.map(([k, label]) => `<button data-tool="${k}" aria-pressed="${k === tool}">${label}</button>`).join('');
    $('tabClub').setAttribute('aria-pressed', state.mode === 'club'); $('tabStay').setAttribute('aria-pressed', state.mode !== 'club');
  }

  /* ---------- the map ---------- */
  const canvas = $('map'), g = canvas.getContext('2d'); let project, unproject;
  function setProjection(w, h) {
    let a = 90, b = -90, c = 180, d = -180;
    for (const s of net.stops) { a = Math.min(a, s.lat); b = Math.max(b, s.lat); c = Math.min(c, s.lon); d = Math.max(d, s.lon); }
    const k = Math.cos((a + b) / 2 * Math.PI / 180), pad = 26, mid = [(c + d) / 2, (a + b) / 2];
    const fit = Math.min((w - pad * 2) / ((d - c) * k || .01), (h - pad * 2) / (b - a || .01)) * view.zoom;
    project = p => [w / 2 + (p.lon - mid[0]) * k * fit + view.x, h / 2 - (p.lat - mid[1]) * fit + view.y];
    unproject = (x, y) => ({ lon: mid[0] + (x - w / 2 - view.x) / fit / k, lat: mid[1] - (y - h / 2 - view.y) / fit });
    return fit;
  }
  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight, r = Math.min(devicePixelRatio || 1, 2);
    if (!w) return;
    if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
    g.setTransform(r, 0, 0, r, 0, 0); const fit = setProjection(w, h);
    g.fillStyle = '#1d0c26'; g.fillRect(0, 0, w, h);
    const size = Math.max(2, squares.dLat * fit * .74);
    squares.forEach((q, i) => {
      const [x, y] = project(q); if (x < -size || y < -size || x > w + size || y > h + size) return;
      const v = results.lit[i];
      g.fillStyle = v < 0 ? '#41274e' : mix(Math.max(0, Math.min(1, v)));
      g.fillRect(x - size / 2, y - size / 2, size, size);
    });
    g.strokeStyle = 'rgba(29,12,38,.55)'; g.lineWidth = Math.min(3, 1 + view.zoom * .4); g.beginPath();
    for (const [a, b] of segments) { const p = project(net.stops[a]), q = project(net.stops[b]); g.moveTo(...p); g.lineTo(...q); }
    g.stroke();
    if (!custom) { g.font = '600 14px Overpass,sans-serif'; g.textAlign = 'center'; for (const [name, lat, lon] of (city==='london' ? LONDON_LABELS : CHATTANOOGA_LABELS)) { const [x, y] = project({ lat, lon }); label(name, x, y); } }
    if (state.mode === 'club') { results.homes.forEach((p, i) => pin(p, i + 1, p.safe)); flag(state.club, 'Club'); }
    else { flag(state.me, 'Home'); flag(state.place, 'You'); }
  }
  const mix = v => { const a = [255, 236, 200], b = [255, 143, 107]; return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * v * v))})`; };
  function label(t, x, y) { g.lineWidth = 4; g.strokeStyle = '#1d0c26'; g.lineJoin = 'round'; g.strokeText(t, x, y); g.fillStyle = '#fff4e4'; g.fillText(t, x, y); }
  function pin(p, n, ok) {
    const [x, y] = project(p); g.beginPath(); g.arc(x, y, 12, 0, 7); g.fillStyle = ok ? '#fff4e4' : '#1d0c26'; g.fill(); g.lineWidth = 3; g.strokeStyle = ok ? '#25112f' : '#ff8f6b'; g.stroke();
    g.fillStyle = ok ? '#25112f' : '#ff8f6b'; g.font = '800 13px Overpass,sans-serif'; g.textAlign = 'center'; g.fillText(n, x, y + 5);
  }
  function flag(p, t) {
    const [x, y] = project(p); g.font = '800 14px Overpass,sans-serif'; g.textAlign = 'center'; const w = g.measureText(t).width + 18;
    g.fillStyle = '#ff8f6b'; g.strokeStyle = '#25112f'; g.lineWidth = 2; g.beginPath(); g.roundRect(x - w / 2, y - 36, w, 25, 5); g.moveTo(x - 7, y - 11); g.lineTo(x, y); g.lineTo(x + 7, y - 11); g.stroke(); g.fill(); g.fillStyle = '#25112f'; g.fillText(t, x, y - 18);
  }
  function zoom(f, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
    const z = Math.max(1, Math.min(14, view.zoom * f)), k = z / view.zoom, cx = canvas.clientWidth / 2, cy = canvas.clientHeight / 2;
    view = z === 1 ? { zoom: 1, x: 0, y: 0 } : { zoom: z, x: (view.x + cx - x) * k + x - cx, y: (view.y + cy - y) * k + y - cy };
    canvas.style.touchAction = z > 1 ? 'none' : 'pan-y'; draw();
  }
  const fingers = new Map(); let moved = 0, gap = 0;
  canvas.addEventListener('pointerdown', e => { fingers.set(e.pointerId, [e.offsetX, e.offsetY]); moved = fingers.size > 1 ? 99 : 0; gap = 0; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    const old = fingers.get(e.pointerId); if (!old) return;
    fingers.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) zoom(d / gap, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); gap = d; return; }
    moved += Math.hypot(e.offsetX - old[0], e.offsetY - old[1]);
    if (view.zoom > 1 && moved > 6) { view.x += e.offsetX - old[0]; view.y += e.offsetY - old[1]; draw(); }
  });
  canvas.addEventListener('pointercancel', e => fingers.delete(e.pointerId));
  canvas.addEventListener('pointerup', e => {
    if (!fingers.delete(e.pointerId) || moved > 8) return;
    const p = unproject(e.offsetX, e.offsetY);
    if (!custom && city === 'london' && (p.lat < 51.435 || p.lat > 51.555 || p.lon < -0.315 || p.lon > -0.105)) { $('networkNote').textContent = 'Choose a location inside the west/central London pilot area.'; return; }
    applied = null;
    if (tool === 'home') { if (state.example) { state.example = false; state.homes = []; } if (state.homes.length < 40) state.homes.push(p); }
    else state[tool] = p;
    update(true);
  });
  canvas.addEventListener('wheel', e => { if (!e.ctrlKey && view.zoom === 1 && e.deltaY > 0) return; e.preventDefault(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.offsetX, e.offsetY); }, { passive: false });
  new ResizeObserver(() => net && draw()).observe(canvas);

  /* ---------- keeping everything in step ---------- */
  function update(all) {
    calculate(); if (all) { compare(); showTools(); } showAnswer(); if (all) showCompare(); draw(); save();
  }
  let waiting = 0;
  $('finish').oninput = e => { stop(); applied = null; state.planned = e.target.value * 60; update(false); clearTimeout(waiting); waiting = setTimeout(() => update(true), 120); };
  function stop() { clearInterval(playing); playing = 0; $('play').textContent = 'Play'; }
  $('play').onclick = () => {
    if (playing) { stop(); update(true); return; }
    const back = state.planned; state.planned = 16 * 3600; $('play').textContent = 'Stop';
    playing = setInterval(() => { state.planned += 300; if (state.planned > Math.min(state.homeBy, 23 * 3600)) { stop(); state.planned = back; update(true); } else update(false); }, 110);
  };
  const fill = () => { $('homeBy').value = [state.homeBy / 3600 | 0, state.homeBy % 3600 / 60].map(x => String(x).padStart(2, '0')).join(':'); $('begin').value = [state.begin / 3600 | 0, state.begin % 3600 / 60].map(x => String(x).padStart(2, '0')).join(':'); for (const k of ['walk', 'pack', 'spare', 'least', 'shift']) $(k).value = state[k]; };
  $('homeBy').onchange = e => { const m = /^(\d\d):(\d\d)/.exec(e.target.value); if (!m) return fill(); state.homeBy = (+m[1] + (+m[1] < 4 ? 24 : 0)) * 3600 + m[2] * 60; applied = null; update(true); };
  $('begin').onchange = e => { const m = /^(\d\d):(\d\d)/.exec(e.target.value); if (!m) return fill(); state.begin = m[1] * 3600 + m[2] * 60; applied = null; update(true); };
  for (const k of ['walk', 'pack', 'spare', 'least', 'shift']) $(k).onchange = e => { state[k] = +e.target.value; applied = null; if (k === 'walk') makeSquares(); update(true); };
  for (const [id, mode] of [['tabClub', 'club'], ['tabStay', 'stay']]) $(id).onclick = () => { stop(); state.mode = mode; update(true); };
  $('tools').onclick = e => { const t = e.target.dataset.tool; if (t) { tool = t; showTools(); } };
  $('bars').onclick = e => { const d = e.target.closest('[data-t]'); if (d) { applied = null; state.planned = Math.max(840, Math.min(1380, d.dataset.t / 60)) * 60; update(true); } };
  $('members').onclick = e => { const x = e.target.dataset.x; if (x !== undefined) { state.example = false; applied = null; state.homes.splice(+x, 1); update(true); } };
  $('clear').onclick = () => { state.homes = []; state.example = false; applied = null; update(true); };
  $('copy').onclick = async () => { try { await navigator.clipboard.writeText($('message').textContent); $('copy').textContent = 'Copied'; } catch { $('copy').textContent = 'Select the text to copy it'; } setTimeout(() => $('copy').textContent = 'Copy message', 2000); };
  $('zoomIn').onclick = () => zoom(1.6); $('zoomOut').onclick = () => zoom(1 / 1.6);

  /* ---------- loading another town ---------- */
  const say = t => { $('fileStatus').textContent = t; };
  const dash = d => d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6);
  async function openTown(date) {
    say('Reading the timetable…'); await new Promise(r => setTimeout(r, 30));
    const feed = Gtfs.toFeed(files, date, Engine.metres);
    if (!feed.trips.length) throw new Error('No buses or trains run on that day. Try another date.');
    const first = !custom; custom = true; $('city').value='custom'; $('networkNote').textContent='Imported network · coverage depends on your timetable.'; useFeed(feed);
    if (first) { const mid = [...net.stops].sort((a, b) => a.lat - b.lat)[net.stops.length >> 1]; state = { ...state, club: { lat: mid.lat, lon: mid.lon }, place: { lat: mid.lat, lon: mid.lon }, me: { lat: net.stops[0].lat, lon: net.stops[0].lon }, homes: [], example: false }; }
    $('source').textContent = `Showing ${feed.agency || 'your timetable'}: ${feed.trips.length.toLocaleString()} trips on ${dash(date)}.`; $('reset').hidden = false;
    applied = null; update(true);
    say('Ready. Move the club, then add homes.' + (feed.frequencies ? ' Some services in this file run “every few minutes” instead of at set times, and may be missing.' : ''));
  }
  const trouble = e => say(e.message + ' The map has not changed.');
  $('file').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 60e6) return say('That file is over 60 MB, which is too large for a phone or browser. Look for one covering a single town or operator.');
    try {
      say('Opening the file…'); files = await Gtfs.unzip(await f.arrayBuffer(), Gtfs.FILES);
      const range = Gtfs.dateRange(files), t = new Date(), today = '' + t.getFullYear() + String(t.getMonth() + 1).padStart(2, '0') + String(t.getDate()).padStart(2, '0');
      if (!range) throw new Error('This file has no calendar, so it is not a complete GTFS timetable.');
      const d = today >= range[0] && today <= range[1] ? today : range[0];
      $('date').min = dash(range[0]); $('date').max = dash(range[1]); $('date').value = dash(d); await openTown(d);
    } catch (err) { trouble(err); }
  };
  $('date').onchange = async e => { if (!files) return say('Choose a timetable file first.'); try { await openTown(e.target.value.replaceAll('-', '')); } catch (err) { trouble(err); } };
  function chooseCity(next) {
    stop(); custom=false; files=null; city=next; state=fresh(city); applied=null; tool='home';
    $('file').value=''; $('date').value=''; say(''); start();
  }
  $('city').onchange = e => { if (e.target.value !== 'custom') chooseCity(e.target.value); };
  $('reset').onclick = () => chooseCity(city);

  function start() {
    const london=city==='london'; $('city').value=city;
    $('networkNote').textContent=london ? 'West/central London bus pilot · 12 January 2027 · 1 pm–midnight. No Tube or live delays.' : 'Chattanooga, Tennessee · original demonstration · 12 January 2027.';
    $('source').textContent=london ? 'Real scheduled bus data from the Department for Transport Bus Open Data Service (26 December 2026 regional GTFS snapshot). West/central London pilot: 208 bus route labels and 3,321 stops, 13:00–24:00 on Tuesday 12 January 2027. Routes leaving the pilot area are clipped; other modes are excluded. UK Open Government Licence.' : 'The example uses the official CARTA bus timetable for Chattanooga, Tennessee, on Tuesday 12 January 2027.';
    $('reset').hidden = true; useFeed(Gtfs.unpack(london ? LONDON : EXAMPLE)); fill(); update(true);
  }
  start();
  document.fonts?.ready.then(draw);
}
