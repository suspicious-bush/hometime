// Builds data/example.js from a published GTFS timetable.  node tools/build-example.cjs gtfs_current.zip
const fs = require('fs'), G = require('../gtfs.js'), E = require('../engine.js');
(async () => {
  const load = async f => { const b = fs.readFileSync(f); return G.unzip(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), G.FILES); };
  const date = '20270112'; // an ordinary Tuesday
  const feeds = []; for (const f of process.argv.slice(2)) feeds.push(G.toFeed(await load(f), date, E.metres));
  feeds.forEach(f => console.log(f.agency, f.stops.length, 'stops', f.trips.length, 'trips', f.skipped, 'skipped'));
  const p = G.pack(feeds.reduce(G.merge));
  fs.writeFileSync(__dirname + '/../data/example.js', '/* CARTA (Chattanooga, Tennessee) bus timetable for Tuesday 12 January 2027.\n * Source: https://github.com/gocarta/gtfs, published by the transit agency. Made by tools/build-example.cjs. */\nself.EXAMPLE = ' + JSON.stringify(p) + ';\n');
  console.log(fs.statSync(__dirname + '/../data/example.js').size);
})();
