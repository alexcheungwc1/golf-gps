# Free Birdie

A free, personal golf GPS and scorecard that runs in a phone browser. No server, accounts or API keys.

- `index.html`, `style.css`, `app.js`: the app
- `core.js`: yardage maths and OpenStreetMap parsing
- `handicap.js`: the unofficial handicap estimate
- `data/bay-area.json`: built-in Bay Area courses, mostly public. Others can be added from the app's search
- `DESIGN.md`: the design rules every screen follows
- `sw.js`: keeps the app and viewed satellite images available without signal
- `tools/`: rebuild the course file, and tests (`node --test tools/*.test.js`)

GPS needs an `https://` address (or `localhost`). Rounds are stored only in the browser, so use Rounds > Export backup.

Course data © OpenStreetMap contributors, available under the Open Database License (openstreetmap.org/copyright). Imagery and elevation: U.S. Geological Survey. Map library: MapLibre GL JS (BSD-3-Clause).
