# HomeTime

**Same club. Same buses. A better finish time.**

[Try the live application](https://suspicious-bush.github.io/hometime/) · [Cosmo Hacks 2026](https://cosmohacks.devpost.com/)

**Entry:** Solo · Middle/High School division · Tech for Student & Community Life

## The problem

After-school clubs can be difficult to attend when a small change in finish time means missing a useful bus connection. Ordinary journey planners answer questions for one traveller; HomeTime helps club organisers compare finish times for the whole group.

## Try it in one minute

1. Open the live application and choose the London pilot under **Transport network**.
2. Select **Plan a club**. The built-in example uses eight fictional home areas near Hammersmith, a 17:45 finish and an 18:30 arrival deadline.
3. With five minutes to pack up and five minutes of spare time for delays, only **3 of 8** example members are predicted to make the deadline.
4. Click **Use 5:20 PM**. The same model now predicts **8 of 8** can arrive by 18:30.
5. Look at the delay comparison, finish-time chart and individual journeys. Change **Spare time for delays** to see how the comparison responds.
6. Try **My evening** to calculate an individual's latest departure time.

| London example | Club finish | Members predicted home by 18:30 |
|---|---:|---:|
| Original plan | 17:45 | 3 / 8 |
| Recommended plan | 17:20 | 8 / 8 |

The members are fictional and the schedules are real. This is potential benefit in a model, not measured outcomes from a school trial.

## Features

- **Club planning:** compare feasible finish times using approximate home areas and a common arrival deadline.
- **Delay comparison:** show how many members can reach home without extra delay, with the selected buffer, and how many are affected.
- **Journey details and map:** display estimated arrival times and scheduled bus legs; highlight reachable areas.
- **My evening:** work backwards from an arrival deadline to estimate the latest departure.
- **GTFS import:** choose a compatible public transport timetable ZIP for another town. Processing runs locally in the browser; it is not uploaded.

## Run locally

Download or clone this repository and open `index.html`. No account, API key, installation or backend is needed for the bundled demos. Alternatively, serve the repository with `python -m http.server 8000` and open `http://localhost:8000`.

## Technology and algorithm

Built with HTML, CSS and JavaScript; Python prepares the bundled London data. The interface uses a canvas map. Routing is deterministic; it does not call an AI model.

1. `gtfs.js` reads timetable files (General Transit Feed Specification, or GTFS) and selects services active on the chosen date.
2. `engine.js` represents each vehicle movement between consecutive stops as a scheduled connection.
3. A forward **Connection Scan Algorithm** processes connections chronologically, tracking reachable stops and whether a passenger can stay on a vehicle or transfer in time.
4. A reverse scan estimates the latest feasible departure for individual journeys.
5. The planner tests candidate finishes at five-minute intervals, taking account of pack-up time, the delay buffer, maximum walking time and the minimum useful club length. It maximises the number predicted home on time; ties favour the smallest change.

| File | Purpose |
|---|---|
| `index.html`, `style.css`, `app.js` | Interface, map, state and results |
| `engine.js` | Routing and finish-time scoring |
| `gtfs.js` | Timetable parsing and import |
| `london.js` | Bundled London timetable and provenance |
| `build-london.py` | London data extraction |
| `tests/engine.test.cjs`, `test-london.cjs` | Automated tests |

## London pilot and data

London is the default network: a **west/central London scheduled bus pilot**, not a complete London journey planner. It contains **3,321 stops, 208 distinct bus route labels and 473,499 scheduled connections**. Service is limited to 13:00–24:00 local time on Tuesday 12 January 2027, within 51.435–51.555° N and −0.315–−0.105° E.

Source: [Department for Transport Bus Open Data Service London GTFS](https://data.bus-data.dft.gov.uk/timetable/download/gtfs-file/london/), snapshot `20261226_044907`. Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Attribution: Department for Transport Bus Open Data Service and contributing operators.

The archive SHA-256 and exact coverage are recorded in `london.js` as `LONDON_META`. Trips are split into contiguous segments at the area/time boundaries. Rebuild using `python build-london.py <london-regional-GTFS.zip> 20270112` with the original snapshot. The original Chattanooga example is still available in the network selector.

## Testing and evidence

Run with Node.js:

```sh
node --test tests/engine.test.cjs test-london.cjs
```

**20 automated tests passed (10 original and 10 London tests), rerun on 26 December 2026.** The suites cover comparison against exhaustive search on 300 random timetables, forward/reverse routing agreement on 2,000 journeys, valid journeys, map reachability, minimum club duration, London source coverage, and the 3/8-to-8/8 example.

The newly added delay-comparison display was separately checked with 0-, 5- and 10-minute buffers. At the example's original 17:45 finish, the no-delay result is 4/8 and the five-minute-buffer result is 3/8; one fictional member is affected. These are software checks, not observed real-world impact.

### Earlier simulation

`node tools/evaluate.cjs` evaluates 360 scenarios (60 venues × six finish times) in the bundled original network. It keeps available journey time fixed at 60 minutes to avoid automatically favouring earlier finishes. An earlier evaluation reported the following average share of area near bus stops reachable within an hour under five-minute packing time and five-minute buffer:

| Dataset | Original finish | Best within 15 minutes |
|---|---:|---:|
| Chattanooga (CARTA) | 18.7% | 26.8% |
| Whatcom County (WTA) | 9.5% | 13.7% |

The Whatcom evaluation used a separate GTFS file; the bundled default evaluation is Chattanooga. Results measure land, not people, and many scenarios gain little or nothing. They are not London validation or evidence of real student outcomes.

## Limitations and future work

- Uses scheduled service only; excludes live delays, traffic, the Tube, rail and travel outside the London pilot.
- Walking time is estimated (4.5 km/h, with a 1.3× straight-line distance factor); transfers have a two-minute allowance. The map is schematic and does not provide verified walking directions.
- No assessment of personal safety, disruption, accessibility or actual journey completion. Check a current journey planner before travelling.
- Frequency-based services and changes of route number while remaining on the same vehicle may not be represented accurately.
- Next steps: test with a real club using approximate, consented locations; widen timetable coverage; compare estimates with actual journeys.

## AI use and entrant contribution

AI assistance was extensive and is disclosed here in line with Cosmo Hacks rules.

- **Claude:** helped research and select the concept, generated the first implementation, initial tests and README.
- **ChatGPT:** independently reviewed the original implementation, identified a map-reachability defect, helped correct it, researched and implemented the London pilot and its tests, guided the entrant through the delay-comparison change, verified the demonstration and helped prepare the README and video visuals.
- **Entrant:** selected HomeTime for the entry, requested the London adaptation, tested the interface, edited and committed the delay-comparison display with ChatGPT guidance ([view the contribution](https://github.com/suspicious-bush/hometime/commit/35a0c846ccabfe762a9a910c8d2a79dec7ba3d4b)), and recorded and synchronized the demo narration.

The display contribution counts predicted arrivals without extra delay, compares them with the existing buffered result and shows the difference in the number of fictional members affected. The routing algorithm and London dataset were AI-assisted implementations, not claimed as independently authored by the entrant. No AI inference takes place in the running application.

## Credits

- London: Department for Transport Bus Open Data Service and operators; Open Government Licence v3.0.
- Original Chattanooga dataset: [CARTA GTFS](https://github.com/gocarta/gtfs), Tuesday 12 January 2027.
- Routing method: Dibbelt, Pajor, Strasser and Wagner, *Connection Scan Algorithm*.
- Font: Overpass.
