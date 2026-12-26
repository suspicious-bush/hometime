// Run with:  node --test tests/
const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../engine.js'), G = require('../gtfs.js');
global.self = global; require('../data/example.js');
const real = E.buildNetwork(G.unpack(self.EXAMPLE));
let seed = 7; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)];
const H = 3600;

function tiny(trips) { // stops about 1.1 km apart in a line, so nothing is walkable
  return E.buildNetwork({ stops: [0, 1, 2, 3, 4].map(i => ({ name: 's' + i, lat: 0, lon: i / 100 })), routes: ['A', 'B', 'C'],
    trips: trips.map(([route, ...s]) => ({ route, stops: s.map(x => x[0]), arr: s.map(x => x[1]), dep: s.map(x => x[1]) })) });
}
test('a direct bus is found, and a missed bus is not', () => {
  const n = tiny([[0, [0, 1000], [1, 1300]]]);
  assert.equal(E.arriveAt(n, E.goingHome(n, n.stops[0], 1000, 60), n.stops[1]).time, 1300);
  assert.equal(E.arriveAt(n, E.goingHome(n, n.stops[0], 1001, 60), n.stops[1]).time, E.INF);
});
test('changing vehicles needs two minutes; staying on needs none', () => {
  const at = t => { const n = tiny([[0, [0, 1000], [1, 1300]], [1, [1, t], [2, 1900]]]); return E.arriveAt(n, E.goingHome(n, n.stops[0], 1000, 60), n.stops[2]).time; };
  assert.equal(at(1419), E.INF); assert.equal(at(1420), 1900);
  const n = tiny([[0, [0, 1000], [1, 1300], [2, 1400]]]);
  assert.equal(E.arriveAt(n, E.goingHome(n, n.stops[0], 1000, 60), n.stops[2]).time, 1400);
});
test('matches a slow, separate exhaustive search on 300 random small timetables', () => {
  for (let k = 0; k < 300; k++) {
    const trips = Array.from({ length: 6 }, () => { let t = 1000 + Math.floor(rnd() * 3000); const s = [0, 1, 2, 3, 4].sort(() => rnd() - .5).slice(0, 2 + Math.floor(rnd() * 3)); return [0, ...s.map(x => [x, t += 60 + Math.floor(rnd() * 500)])]; });
    const n = tiny(trips), start = 900 + Math.floor(rnd() * 800);
    const best = Array(5).fill(E.INF);
    (function go(stop, ready, used) { trips.forEach((t, i) => { if (used.includes(i)) return; const s = t.slice(1), a = s.findIndex(x => x[0] === stop);
      if (a < 0 || s[a][1] < ready) return; for (const [to, arr] of s.slice(a + 1)) { best[to] = Math.min(best[to], arr); go(to, arr + E.CHANGE_TIME, [...used, i]); } }); })(0, start, []);
    const scan = E.goingHome(n, n.stops[0], start, 60);
    for (let s = 1; s < 5; s++) assert.equal(scan.off[s], best[s]);
  }
});
test('forward and backward scans agree on the real timetable (2,000 random journeys)', () => {
  let yes = 0;
  for (let k = 0; k < 40; k++) {
    const home = pick(real.stops), by = 18 * H + Math.floor(rnd() * 5 * H), back = E.latestLeave(real, home, by, 900);
    for (let j = 0; j < 50; j++) {
      const from = pick(real.stops), last = E.leaveBy(real, back, from);
      if (last < 0) { assert.ok(E.arriveAt(real, E.goingHome(real, from, 6 * H, 900), home).time > by); continue; }
      yes++;
      assert.ok(E.arriveAt(real, E.goingHome(real, from, last, 900), home).time <= by, 'leaving at the limit works');
      assert.ok(E.arriveAt(real, E.goingHome(real, from, last + 1, 900), home).time > by, 'one second later does not');
    }
  }
  assert.ok(yes > 300, 'enough possible journeys: ' + yes);
});
test('every step shown to the user is a real vehicle caught in time', () => {
  let n = 0;
  for (let k = 0; k < 300; k++) {
    const a = pick(real.stops), b = pick(real.stops), t = 15 * H + Math.floor(rnd() * 5 * H);
    const j = E.journey(real, E.goingHome(real, a, t, 900), b); if (!j) continue;
    let ready = t, at = null;
    for (const l of j.legs) {
      const tr = real.feed.trips[l.trip], i = tr.stops.findIndex((s, x) => s === l.from && tr.dep[x] === l.dep), e = tr.stops.findIndex((s, x) => x > i && s === l.to && tr.arr[x] === l.arr);
      assert.ok(i >= 0 && e > i);
      const s = real.stops[l.from], w = at === null ? E.walkSeconds(E.metres(a.lat, a.lon, s.lat, s.lon)) : real.paths[at].find(p => p.stop === l.from).walk;
      assert.ok(ready + w <= l.dep); ready = l.arr + E.CHANGE_TIME; at = l.to; n++;
    }
  }
  assert.ok(n > 200);
});
test('recommendation: most people home, then the smallest change', () => {
  const r = [{ finish: 0, home: 3 }, { finish: 300, home: 5 }, { finish: 600, home: 2 }, { finish: 1500, home: 5 }, { finish: 9000, home: 9 }].map(x => ({ area: 0, average: 1, ...x }));
  assert.equal(E.recommend(r, 600, 1800, false).finish, 300);
});
test('map: a square is lit exactly when it can get home (found by an outside review)', () => {
  const club = real.stops.find(s => /HOWARD SCHOOL/.test(s.name)), by = 19.25 * H, squares = E.makeSquares(real, 300, 900);
  for (const f of [15, 16, 17, 17.75, 18.5]) {
    const scan = E.goingHome(real, club, f * H, 900); let lit = 0, can = 0;
    for (const q of squares) { const t = E.arriveAt(real, scan, q, q.near).time; if (t <= by) can++; if (E.glow(by - t, 5400) >= 0) lit++; }
    assert.equal(lit, can);
  }
  assert.equal(E.glow(99999, 5400), 0); assert.equal(E.glow(0, 5400), 1); assert.equal(E.glow(-1, 5400), -1);
});
test('recommendation never cuts the club below its shortest length', () => {
  const r = [{ finish: 0, home: 9 }, { finish: 300, home: 5 }, { finish: 600, home: 2 }].map(x => ({ area: 0, average: 1, ...x }));
  assert.equal(E.recommend(r, 600, 1800, false, 200).finish, 300);
});
test('leave-by time is exact to the minute', () => {
  const club = real.stops.find(s => /HOWARD SCHOOL/.test(s.name)), o = { venue: club, homes: real.stops.filter((_, i) => i % 100 === 0), maxWalk: 900, homeBy: 19.25 * H };
  const at = t => E.scoreFinish(real, { ...o, packUp: 0 }, t).home, d = E.doorTime(real, o, 17.5 * H);
  assert.equal(at(d.time), d.count); assert.ok(at(d.time + 60) < d.count);
});
test('GTFS: quoted commas, missing times and service exceptions', () => {
  assert.deepEqual(G.splitLine('a,"b, ""c""",d'), ['a', 'b, "c"', 'd']);
  const f = { 'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\na,A,0,0\nb,B,0,0.01\nc,C,0,0.02\n', 'routes.txt': 'route_id,route_short_name\nr,1\n',
    'trips.txt': 'route_id,service_id,trip_id\nr,wk,t1\nr,x,t2\n', 'stop_times.txt': 'trip_id,arrival_time,departure_time,stop_id,stop_sequence\nt1,24:10:00,24:10:00,a,1\nt1,,,b,2\nt1,24:20:00,24:20:00,c,3\n',
    'calendar.txt': 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nwk,1,1,1,1,1,0,0,20260101,20261231\n', 'calendar_dates.txt': 'service_id,date,exception_type\nwk,20261225,2\n' };
  assert.equal(G.toFeed(f, '20261224', E.metres).trips[0].arr[1], 24 * H + 900);
  assert.equal(G.toFeed(f, '20261225', E.metres).trips.length, 0);
  assert.equal(G.toFeed(f, '20261226', E.metres).trips.length, 0);
});
