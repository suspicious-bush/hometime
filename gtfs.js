/* Reads a GTFS timetable (.zip), the open format most transit agencies publish.
 * No libraries: the browser's own DecompressionStream does the unzipping. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Gtfs = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* A zip ends with an index of its files. Find it, then unpack only the ones we need. */
  async function unzip(buffer, wanted) {
    const v = new DataView(buffer), bytes = new Uint8Array(buffer), files = {};
    let e = buffer.byteLength - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('This is not a zip file.');
    let p = v.getUint32(e + 16, true);
    for (let i = v.getUint16(e + 10, true); i > 0; i--) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error('This zip file is damaged or too large to read.');
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
      const nameLen = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
      const path = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
      const name = path.split('/').pop();
      if (wanted.includes(name) && !path.includes('__MACOSX')) {
        const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
        const raw = new Blob([bytes.subarray(start, start + size)]);
        if (method !== 0 && method !== 8) throw new Error('This zip uses a compression type that is not supported.');
        const s = method === 0 ? raw.stream() : raw.stream().pipeThrough(new DecompressionStream('deflate-raw'));
        files[name] = await new Response(s).text();
      }
      p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return files;
  }

  function splitLine(line) {
    if (!line.includes('"')) return line.split(',');
    const out = []; let cur = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { if (quoted && line[i + 1] === '"') { cur += '"'; i++; } else quoted = !quoted; }
      else if (ch === ',' && !quoted) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur); return out;
  }
  /* Calls each(row) line by line, so large files do not need a second copy in memory. */
  function readCsv(text, columns, each) {
    let pos = text.charCodeAt(0) === 0xFEFF ? 1 : 0, index = null;
    while (pos < text.length) {
      let end = text.indexOf('\n', pos); if (end < 0) end = text.length;
      const line = text.slice(pos, end).replace(/\r$/, ''); pos = end + 1;
      if (!line) continue;
      const cells = splitLine(line);
      if (!index) { const h = cells.map(c => c.trim()); index = columns.map(c => h.indexOf(c)); continue; }
      each(index.map(i => i < 0 ? '' : (cells[i] || '').trim()));
    }
  }
  function seconds(s) {
    const m = /^(\d+):(\d\d):(\d\d)$/.exec(s); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : -1;
  }

  /* Which services run on a date (YYYYMMDD)? Weekly pattern first, then the exceptions. */
  function servicesOn(files, date) {
    const day = new Date(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6)).getDay(), on = new Set();
    readCsv(files['calendar.txt'] || '', ['service_id', 'start_date', 'end_date', 'sunday', 'monday', 'tuesday',
      'wednesday', 'thursday', 'friday', 'saturday'], r => { if (r[1] <= date && date <= r[2] && r[3 + day] === '1') on.add(r[0]); });
    readCsv(files['calendar_dates.txt'] || '', ['service_id', 'date', 'exception_type'], r => {
      if (r[1] === date) { if (r[2] === '1') on.add(r[0]); else on.delete(r[0]); } });
    return on;
  }
  function dateRange(files) {
    let a = '99999999', b = '0';
    const add = d => { if (d && d < a) a = d; if (d && d > b) b = d; };
    readCsv(files['calendar.txt'] || '', ['start_date', 'end_date'], r => { add(r[0]); add(r[1]); });
    if (b === '0') readCsv(files['calendar_dates.txt'] || '', ['date'], r => add(r[0]));
    return b === '0' ? null : [a, b];
  }

  /* Timetables often leave minor stops blank. Fill them in, sharing the time out by distance. */
  function fillGaps(rows, stops, metres) {
    const known = rows.map((r, i) => r.arr >= 0 || r.dep >= 0 ? i : -1).filter(i => i >= 0);
    for (const i of known) { if (rows[i].arr < 0) rows[i].arr = rows[i].dep; if (rows[i].dep < 0) rows[i].dep = rows[i].arr; }
    if (known.length < 2) return null;
    rows = rows.slice(known[0], known[known.length - 1] + 1);
    let a = 0;
    for (let b = 1; b < rows.length; b++) if (rows[b].arr >= 0) {
      const d = [0];
      for (let i = a + 1; i <= b; i++) d.push(d[d.length - 1] +
        metres(stops[rows[i - 1].stop].lat, stops[rows[i - 1].stop].lon, stops[rows[i].stop].lat, stops[rows[i].stop].lon) + 1);
      for (let i = a + 1; i < b; i++)
        rows[i].arr = rows[i].dep = Math.round(rows[a].dep + (rows[b].arr - rows[a].dep) * d[i - a] / d[b - a]);
      a = b;
    }
    for (let i = 1; i < rows.length; i++) if (rows[i].arr < rows[i - 1].dep || rows[i].dep < rows[i].arr) return null;
    return rows;
  }

  const FILES = ['stops.txt', 'routes.txt', 'trips.txt', 'stop_times.txt', 'calendar.txt', 'calendar_dates.txt', 'agency.txt', 'frequencies.txt'];

  function toFeed(files, date, metres) {
    for (const f of FILES.slice(0, 4)) if (!files[f]) throw new Error('This file has no ' + f + ', so it is not a complete GTFS timetable.');
    const on = servicesOn(files, date), stops = [], stopAt = new Map(), routes = [], routeAt = new Map(), trips = new Map();
    readCsv(files['stops.txt'], ['stop_id', 'stop_name', 'stop_lat', 'stop_lon'], r => {
      const lat = parseFloat(r[2]), lon = parseFloat(r[3]);
      if (isFinite(lat) && isFinite(lon)) { stopAt.set(r[0], stops.length); stops.push({ name: r[1], lat, lon }); } });
    readCsv(files['routes.txt'], ['route_id', 'route_short_name', 'route_long_name'], r => {
      routeAt.set(r[0], routes.length); routes.push(r[1] || r[2] || r[0]); });
    readCsv(files['trips.txt'], ['trip_id', 'route_id', 'service_id'], r => { if (on.has(r[2])) trips.set(r[0], { route: routeAt.get(r[1]) ?? 0, rows: [] }); });
    readCsv(files['stop_times.txt'], ['trip_id', 'arrival_time', 'departure_time', 'stop_id', 'stop_sequence', 'pickup_type', 'drop_off_type'], r => {
      const t = trips.get(r[0]);
      if (t && stopAt.has(r[3])) t.rows.push({ seq: +r[4], arr: seconds(r[1]), dep: seconds(r[2]), stop: stopAt.get(r[3]), noOn: r[5] === '1', noOff: r[6] === '1' }); });
    const out = []; let skipped = 0;
    for (const t of trips.values()) {
      const rows = fillGaps(t.rows.sort((a, b) => a.seq - b.seq), stops, metres);
      if (!rows) { skipped++; continue; }
      out.push({ route: t.route, stops: rows.map(r => r.stop), arr: rows.map(r => r.arr), dep: rows.map(r => r.dep),
        noOn: rows.map(r => r.noOn), noOff: rows.map(r => r.noOff) });
    }
    let agency = ''; readCsv(files['agency.txt'] || '', ['agency_name'], r => { agency = agency || r[0]; });
    return keepUsedStops({ stops, routes, trips: out, agency, date, skipped, frequencies: (files['frequencies.txt'] || '').trim().split('\n').length > 1 });
  }
  function keepUsedStops(feed) {
    const map = new Map(), stops = [];
    for (const t of feed.trips) t.stops = t.stops.map(s => { if (!map.has(s)) { map.set(s, stops.length); stops.push(feed.stops[s]); } return map.get(s); });
    feed.stops = stops; return feed;
  }
  function merge(a, b) {
    const s = a.stops.length, r = a.routes.length;
    return { ...a, stops: a.stops.concat(b.stops), routes: a.routes.concat(b.routes), agency: a.agency + ' and ' + b.agency,
      trips: a.trips.concat(b.trips.map(t => ({ ...t, route: t.route + r, stops: t.stops.map(x => x + s) }))) };
  }

  /* Compact form for the bundled example: trips that share a stop list store it once. */
  function pack(feed) {
    const patterns = [], at = new Map();
    const trips = feed.trips.map(t => {
      const flags = t.stops.map((_, i) => (t.noOn[i] ? 1 : 0) + (t.noOff[i] ? 2 : 0)).join('');
      const k = t.route + '|' + t.stops + '|' + flags;
      if (!at.has(k)) { at.set(k, patterns.length); patterns.push([t.route, t.stops, +flags ? flags : '']); }
      const row = [at.get(k)]; let last = 0;
      t.stops.forEach((_, i) => { const a = t.arr[i], d = t.dep[i]; row.push(a === d ? a - last : [a - last, d - a]); last = d; });
      return row;
    });
    return { agency: feed.agency, date: feed.date, routes: feed.routes, stops: feed.stops.map(s => [s.name, +s.lat.toFixed(5), +s.lon.toFixed(5)]), patterns, trips };
  }
  function unpack(p) {
    return { agency: p.agency, date: p.date, routes: p.routes, stops: p.stops.map(([name, lat, lon]) => ({ name, lat, lon })),
      trips: p.trips.map(row => {
        const [route, stops, flags] = p.patterns[row[0]], arr = [], dep = []; let last = 0;
        for (let i = 1; i < row.length; i++) { const [a, d] = Array.isArray(row[i]) ? row[i] : [row[i], 0]; arr.push(last + a); last += a + d; dep.push(last); }
        return { route, stops, arr, dep, noOn: flags ? [...flags].map(f => +f & 1) : null, noOff: flags ? [...flags].map(f => +f & 2) : null };
      }) };
  }
  return { FILES, unzip, readCsv, splitLine, seconds, servicesOn, dateRange, toFeed, merge, pack, unpack };
});
