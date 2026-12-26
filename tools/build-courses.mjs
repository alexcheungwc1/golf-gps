// Rebuilds data/bay-area.json from Overpass responses saved one per county:
//   node tools/build-courses.mjs folder-with-county-json-files
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { parseCourses, addElevation, addSlopes, lineLen, pack, YD } from '../core.js';

// OpenStreetMap rarely records who may play, so this was sorted by hand in December 2026.
// "check" means public access is limited, or the course may have closed.
const CHECK = /Moffett Field|StoneTree|Silverado|CordeValle|Diablo Hills|Fairgrounds Golf/;
const PRIVATE = /Boundary Oak$|Diablo Country Club|Orinda|Moraga|Claremont|Sequoyah|Round Hill|Contra Costa Country|Crow Canyon|Creekside|Dollar Ranch/;
// Left out: private clubs you can still add by search, closed courses, and duplicate outlines.
const SKIP = /TPC Stonebrae|Ruby Hill|Castlewood|Oakhurst|The Falls|The Lakeside|Meadow Club|Marin Country|The Villages|Saratoga Country|Boulder Ridge|Palo Alto Hills|La Rinconada|Almaden|Los Altos|Stanford|Silver Creek|San Francisco Golf Club|Olympic Club|Lake Merced|Green Hills|California Golf Club|Menlo Country|Peninsula Golf|Sharon Heights|Burlingame Country|Green Valley Country|Adobe Creek/;
const SKIP_IDS = new Set(['r3571085', 'r3571085-2']);
const RENAME = { 'w23631167': 'Monarch Bay, Tony Lema Course', 'w23631167-2': 'Monarch Bay, Marina Course', 'w16753068-2': 'TPC Harding Park, Fleming 9', 'w114224317-2': 'Poppy Ridge, Ridge 9' };

const dir = process.argv[2], county = {}, els = [];
for (const f of readdirSync(dir).filter(f => f.endsWith('.json'))) {
  const e = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')).elements; els.push(...e);
  for (const x of e) if (x.tags?.leisure === 'golf_course') county[x.type[0] + x.id] ||= f.replace('.json', '').replace(/_/g, ' ');
}
const courses = parseCourses(els, { w43985634: 'w23631167' }).filter(c => !SKIP.test(c.name) && !SKIP_IDS.has(c.id));
for (const c of courses) {
  c.county = county[c.id.split('-')[0]];
  c.access = CHECK.test(c.name) ? 'check' : PRIVATE.test(c.name) ? 'private' : 'public';
  if (RENAME[c.id]) { c.name = RENAME[c.id]; c.multi = false; }
  c.name = c.name.replace(' & Brewery', '').replace('Summit Ponte', 'Summitpointe').replace('Blue Rock Spring ', 'Blue Rock Springs ').replace('Peacock Gap Golf Country', 'Peacock Gap Golf & Country'); delete c.sub;
}
await addElevation(courses);
// Greens rebuilt around or after the USGS survey would show the old surface, so leave them out.
const REBUILT = /Poppy Ridge|Golden Gate Park|Corica Park/i;
await addSlopes(courses.filter(c => !REBUILT.test(c.name)).flatMap(c => c.holes));
courses.sort((a, b) => a.name.localeCompare(b.name));
const out = JSON.stringify(courses.map(pack));
writeFileSync(new URL('../data/bay-area.json', import.meta.url), out);
for (const c of courses) console.log(c.access.padEnd(7), c.county.padEnd(13), c.name, '|', c.holes.length, 'par', c.par || '?', '|', Math.round(c.holes.reduce((s, h) => s + lineLen(h.line) * YD, 0)), 'yd', c.holes.every(h => h.el) ? '' : 'NO ELEV', c.holes.every(h => h.green) ? '' : 'missing green');
console.log(courses.length, 'rounds,', Math.round(out.length / 1024), 'KB');
