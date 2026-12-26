// How much can a small change of finish time help?
//   node tools/evaluate.cjs                              the bundled example
//   node tools/evaluate.cjs timetable.zip 20270112       any GTFS file and date
// Clubs are placed at 60 stops spread evenly through the stop list, not chosen by hand.
// Everyone gets the SAME 60 minutes to get home after whichever finish is chosen, so finishing
// earlier cannot win just by leaving more of the evening. The group leaves 5 minutes after the finish.
const fs = require('fs'), E = require('../engine.js'), G = require('../gtfs.js'), H = 3600;
(async () => {
  let feed; const [file, date] = process.argv.slice(2);
  if (file) { const b = fs.readFileSync(file); feed = G.toFeed(await G.unzip(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), G.FILES), date, E.metres); }
  else { global.self = global; require('../data/example.js'); feed = G.unpack(self.EXAMPLE); }
  const net = E.buildNetwork(feed), squares = E.makeSquares(net, net.stops.length > 3000 ? 600 : 300, 900);
  const venues = Array.from({ length: 60 }, (_, i) => net.stops[Math.floor(i * net.stops.length / 60)]);
  console.log(feed.agency, feed.date, net.stops.length, 'stops', net.trips, 'trips');
  const mid = a => a.sort((x, y) => x - y)[a.length >> 1], pc = x => (x * 100).toFixed(1);
  for (const [spare, only] of [[0, 'either way'], [300, 'either way'], [300, 'earlier only']]) {
    let a = 0, b = 0, n = 0, five = 0; const gains = [];
    for (const v of venues) for (let f = 16; f <= 21; f++) {
      const at = t => E.scoreFinish(net, { venue: v, homes: [], squares, packUp: 300, spare, maxWalk: 900, homeBy: t + H }, t).area;
      const now = at(f * H); let best = now;
      for (let m = -15; m <= (only === 'either way' ? 15 : 0); m += 5) best = Math.max(best, at(f * H + m * 60));
      a += now; b += best; n++; gains.push(best - now); if (best - now >= .05) five++;
    }
    console.log(`  spare ${spare / 60} min, up to 15 min ${only}: ${pc(a / n)}% -> ${pc(b / n)}% (median gain ${pc(mid(gains))} points; 5+ points in ${five} of ${n})`);
  }
})();
