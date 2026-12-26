/* HomeTime engine: timetable routing with the Connection Scan Algorithm (CSA).
 * All times are seconds after midnight. A bus at 00:30 the next morning is 24:30.
 *
 *  buildNetwork(feed)              timetable  -> sorted list of "connections"
 *  goingHome(net, place, t)        "club ends at t: when could you reach every stop?"   (forward scan)
 *  latestLeave(net, home, by)      "home by `by`: how late could you leave every stop?" (backward scan)
 *  compareFinishTimes(...)         tries each finish time and scores it
 *  recommend(...)                  picks the best one
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const WALK_SPEED = 1.25;   // metres per second (4.5 km/h)
  const DETOUR = 1.3;        // streets are not straight lines
  const CHANGE_TIME = 120;   // seconds needed to change vehicles
  const CHANGE_RADIUS = 300; // metres (straight line) you may walk between vehicles
  const INF = 1e9;

  function metres(lat1, lon1, lat2, lon2) {
    const rad = Math.PI / 180;
    const x = (lon2 - lon1) * rad * Math.cos((lat1 + lat2) / 2 * rad);
    const y = (lat2 - lat1) * rad;
    return Math.hypot(x, y) * 6371000;
  }
  const walkSeconds = m => Math.round(m * DETOUR / WALK_SPEED);

  /* A square grid so "which stops are near here?" does not check every stop. */
  function makeGrid(stops, size) {
    const lat0 = stops.length ? stops[0].lat : 0;
    const dLat = size / 111195, dLon = dLat / Math.cos(lat0 * Math.PI / 180);
    const cells = new Map();
    stops.forEach((s, i) => {
      const k = Math.floor(s.lat / dLat) + ',' + Math.floor(s.lon / dLon);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(i);
    });
    return { near(lat, lon, radius) {
      const found = [], r = Math.ceil(radius / size) + 1;
      const a = Math.floor(lat / dLat), b = Math.floor(lon / dLon);
      for (let i = a - r; i <= a + r; i++) for (let j = b - r; j <= b + r; j++)
        for (const s of cells.get(i + ',' + j) || []) {
          const m = metres(lat, lon, stops[s].lat, stops[s].lon);
          if (m <= radius) found.push({ stop: s, walk: walkSeconds(m) });
        }
      return found;
    } };
  }

  /* feed = { stops:[{name,lat,lon}], routes:[name], trips:[{route, stops:[..], arr:[..], dep:[..], noOn?, noOff?}] }
   * One connection = one vehicle going from one stop to the next, without stopping between. */
  function buildNetwork(feed) {
    const list = [];
    feed.trips.forEach((t, trip) => {
      for (let i = 0; i + 1 < t.stops.length; i++)
        list.push({ trip, seq: i, from: t.stops[i], to: t.stops[i + 1], dep: t.dep[i], arr: t.arr[i + 1],
          canOn: !(t.noOn && t.noOn[i]), canOff: !(t.noOff && t.noOff[i + 1]) });
    });
    list.sort((a, b) => a.dep - b.dep || a.trip - b.trip || a.seq - b.seq);
    const grid = makeGrid(feed.stops, 400);
    const paths = feed.stops.map(s => grid.near(s.lat, s.lon, CHANGE_RADIUS));
    return { feed, stops: feed.stops, conns: list, paths, grid, trips: feed.trips.length };
  }

  const reachOnFoot = (net, place, maxWalk) =>
    net.grid.near(place.lat, place.lon, maxWalk * WALK_SPEED / DETOUR);

  /* Forward scan. Look at every connection once, in departure order.
   * You can ride it if you are already on that vehicle, or you are at its stop in time. */
  function goingHome(net, place, leaveAt, maxWalk) {
    const n = net.stops.length;
    const ready = new Float64Array(n).fill(INF);  // earliest you could board at a stop
    const off = new Float64Array(n).fill(INF);    // earliest you could step off at a stop
    const boarded = new Int32Array(net.trips).fill(-1);
    const via = new Array(n), readyFrom = new Int32Array(n).fill(-1);
    for (const { stop, walk } of reachOnFoot(net, place, maxWalk)) ready[stop] = leaveAt + walk;

    let lo = 0, hi = net.conns.length;            // binary search: skip everything already gone
    while (lo < hi) { const m = (lo + hi) >> 1; if (net.conns[m].dep < leaveAt) lo = m + 1; else hi = m; }
    for (let i = lo; i < net.conns.length; i++) {
      const c = net.conns[i];
      if (boarded[c.trip] < 0) {
        if (!c.canOn || ready[c.from] > c.dep) continue;
        boarded[c.trip] = i;
      }
      if (!c.canOff || c.arr >= off[c.to]) continue;
      off[c.to] = c.arr;
      via[c.to] = { on: boarded[c.trip], offAt: i };
      for (const p of net.paths[c.to]) {
        const t = c.arr + CHANGE_TIME + p.walk;
        if (t < ready[p.stop]) { ready[p.stop] = t; readyFrom[p.stop] = c.to; }
      }
    }
    return { place, leaveAt, maxWalk, off, via, readyFrom };
  }

  /* Earliest time at a home, given a forward scan. */
  function arriveAt(net, scan, home, near) {
    const direct = walkSeconds(metres(scan.place.lat, scan.place.lon, home.lat, home.lon));
    let best = direct <= scan.maxWalk ? scan.leaveAt + direct : INF, stop = -1;
    for (const p of near || reachOnFoot(net, home, scan.maxWalk)) {
      const t = scan.off[p.stop] + p.walk;
      if (t < best) { best = t; stop = p.stop; }
    }
    return { time: best, stop };
  }

  /* Turn a result into readable steps by walking backwards through what we stored. */
  function journey(net, scan, home) {
    const end = arriveAt(net, scan, home);
    if (end.time >= INF) return null;
    const legs = [];
    let stop = end.stop;
    while (stop >= 0 && legs.length < 12) {
      const v = scan.via[stop], a = net.conns[v.on], b = net.conns[v.offAt];
      legs.unshift({ route: net.feed.routes[net.feed.trips[a.trip].route], trip: a.trip,
        from: a.from, to: b.to, dep: a.dep, arr: b.arr });
      stop = scan.readyFrom[a.from];
      if (stop >= 0 && !(scan.off[stop] < a.dep)) break;
    }
    return { arrive: end.time, legs };
  }

  /* Backward scan: the same idea in reverse. Latest connections first. */
  function latestLeave(net, home, by, maxWalk) {
    const n = net.stops.length;
    const mustBeOff = new Float64Array(n).fill(-INF); // latest useful time to step off here
    const board = new Float64Array(n).fill(-INF);     // latest vehicle from here that gets you home
    const good = new Uint8Array(net.trips);
    for (const { stop, walk } of reachOnFoot(net, home, maxWalk)) mustBeOff[stop] = by - walk;
    for (let i = net.conns.length - 1; i >= 0; i--) {
      const c = net.conns[i];
      if (!good[c.trip]) {
        if (!c.canOff || c.arr > mustBeOff[c.to]) continue;
        good[c.trip] = 1;
      }
      if (!c.canOn || c.dep <= board[c.from]) continue;
      board[c.from] = c.dep;
      for (const p of net.paths[c.from]) {
        const t = c.dep - CHANGE_TIME - p.walk;
        if (t > mustBeOff[p.stop]) mustBeOff[p.stop] = t;
      }
    }
    return { home, by, maxWalk, board };
  }
  function leaveBy(net, scan, place, near) {
    const direct = walkSeconds(metres(scan.home.lat, scan.home.lon, place.lat, place.lon));
    let best = direct <= scan.maxWalk ? scan.by - direct : -INF;
    for (const p of near || reachOnFoot(net, place, scan.maxWalk)) best = Math.max(best, scan.board[p.stop] - p.walk);
    return best;
  }

  /* Map squares close enough to a stop to walk. Used for the picture and the "area" score. */
  function makeSquares(net, size, maxWalk) {
    const dLat = size / 111195, dLon = dLat / Math.cos(net.stops[0].lat * Math.PI / 180);
    const r = Math.ceil(maxWalk * WALK_SPEED / DETOUR / size), seen = new Map();
    for (const s of net.stops) {
      const a = Math.round(s.lat / dLat), b = Math.round(s.lon / dLon);
      for (let i = a - r; i <= a + r; i++) for (let j = b - r; j <= b + r; j++) {
        const k = i * 1e6 + j;
        if (!seen.has(k)) seen.set(k, { lat: i * dLat, lon: j * dLon });
      }
    }
    const out = [];
    for (const q of seen.values()) { q.near = reachOnFoot(net, q, maxWalk); if (q.near.length) out.push(q); }
    return Object.assign(out, { dLat, dLon });
  }

  /* Map colour for a square: -1 = cannot get home, otherwise 0 (lots of time left) to 1 (only just).
   * Reachable must never become negative, however early someone gets home. */
  const glow = (spare, range) => spare < 0 ? -1 : Math.max(0, 1 - spare / range);

  /* The last minute the group can walk out and still get as many people home. */
  function doorTime(net, o, finish) {
    const count = t => { const s = goingHome(net, o.venue, t, o.maxWalk); return o.homes.filter(h => arriveAt(net, s, h).time <= o.homeBy).length; };
    const target = count(finish); if (!target) return null;
    let t = finish; while (t < o.homeBy && count(t + 60) >= target) t += 60;
    return { time: t, count: target };
  }

  /* A member only counts if they get home even when the group leaves `spare` seconds late. */
  function scoreFinish(net, o, finish) {
    const scan = goingHome(net, o.venue, finish + o.packUp + (o.spare || 0), o.maxWalk);
    let home = 0, trip = 0;
    for (const h of o.homes) {
      const t = arriveAt(net, scan, h).time;
      if (t <= o.homeBy) { home++; trip += t - finish; }
    }
    let area = 0;
    for (const q of o.squares || []) if (arriveAt(net, scan, q, q.near).time <= o.homeBy) area++;
    return { finish, home, area: o.squares && o.squares.length ? area / o.squares.length : 0,
      average: home ? trip / home : INF };
  }
  function compareFinishTimes(net, o, from, to, step) {
    const rows = [];
    for (let t = from; t <= to; t += step) rows.push(scoreFinish(net, o, t));
    return rows;
  }

  /* Best = most members home; then smallest change of time; then shortest average trip.
   * With no members entered, use the area score instead. */
  function recommend(rows, planned, maxShift, useArea, earliest = 0) {
    const score = r => useArea ? Math.round(r.area * 200) : r.home;
    return rows.filter(r => r.finish === planned || (Math.abs(r.finish - planned) <= maxShift && r.finish >= earliest)).sort((a, b) =>
      score(b) - score(a) || Math.abs(a.finish - planned) - Math.abs(b.finish - planned) || a.average - b.average)[0];
  }

  return { INF, WALK_SPEED, DETOUR, CHANGE_TIME, CHANGE_RADIUS, metres, walkSeconds, buildNetwork, goingHome, arriveAt,
    journey, latestLeave, leaveBy, makeSquares, glow, doorTime, scoreFinish, compareFinishTimes, recommend, reachOnFoot };
});
