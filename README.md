# HomeTime

**Find the finish time that gets everyone home.**

A club that ends at 5:45 can strand members who would have been fine at 5:30, because the last useful bus has just left. HomeTime reads a real bus timetable, lights up every neighborhood that can still get home, and suggests a better finish time.

Open `index.html`. There is nothing to install, no account and no server.

## What it does
- **Plan a club:** place the club and rough home areas. See who can be home in time, each person's journey, and the best finish time within the limit you set.
- **My evening:** see the latest you can leave any place and still get home.
- **Use your own town:** open any agency's GTFS timetable (.zip). It is read in the browser and never uploaded.

## Does it make a difference?
`node tools/evaluate.cjs` places clubs at 60 evenly spread stops, each with 6 finish times from 4 pm to 9 pm (360 cases). Everyone gets the same 60 minutes to get home after whichever finish time is chosen. The group leaves 5 minutes after the finish, and must still make it if they run 5 minutes late.

| Area near bus stops that can get home | Original finish | Best within 15 minutes |
|---|---|---|
| Chattanooga (CARTA) | 18.7% | 26.8% |
| Whatcom County (WTA) | 9.5% | 13.7% |

The gain is uneven: many finish times cannot be improved. If clubs can only finish earlier, never later, it falls to 25.2% and 11.9%, and at least half of the cases gain almost nothing. This uses scheduled timetables on one weekday, and measures land, not people.

## How it works
1. `gtfs.js` unzips and reads the timetable, and picks the services running that day.
2. `engine.js` turns it into *connections*: one vehicle going from one stop to the next.
3. The **Connection Scan Algorithm** reads the connections once in time order. You can take one if you are already on that vehicle or can reach its stop in time.
4. Running the scan backwards answers "what is the latest I can leave?"
5. For each allowed finish time, it counts who gets home even if the group runs late. The best wins; ties go to the smallest change. It never cuts the club below its shortest useful length.

Assumptions: walking 4.5 km/h, streets 1.3 times longer than a straight line, two minutes to change vehicles.

## Tests
`node --test tests/engine.test.cjs`. These include a comparison with a separate exhaustive search on 300 random timetables, and a check that the forward and backward scans agree on 2,000 real journeys.

An outside review found that the first map hid places people reached very early (344 squares lit instead of 1,569 at 4 pm). That is fixed, and a test now guards against it.

## Limits
No live delays, no real street routes, and no judgment of whether a walk is safe. Services that run "every few minutes" rather than at set times may be missing. Buses that change route number while you stay on board are treated as a change.

## Credits
- Timetable: [CARTA, Chattanooga](https://github.com/gocarta/gtfs), for Tuesday 12 January 2027
- Method: Dibbelt, Pajor, Strasser and Wagner, *Connection Scan Algorithm*
- Font: Overpass

## AI use
Claude helped research and choose the idea and wrote the first version of the code, tests and this README. ChatGPT helped with earlier project research and reviewed the first version, finding the map bug. *(Update this with what you changed, tested and learned.)*
