# Free Birdie design specification

Apple's Human Interface Guidelines decide any disagreement. `tools/design.test.js` checks the measurable rules.

## What was taken from each system

| System | Its rule | Decision here |
|---|---|---|
| Apple HIG | 17 pt body text, 11 pt minimum, 44 pt controls, about 12 pt between bezelled controls, 4.5:1 contrast, larger text support, safe areas | Adopted as the base for type, touch, contrast and accessibility |
| Material 3 | Breakpoints at 600 and 840; bottom navigation when compact, rail when expanded | Adopted. Bottom bar below 840, side rail from 840 |
| Fluent 2 | 4 px base; also allows 2, 6 and 10 | 4 px base adopted, the off-grid 2, 6 and 10 rejected |
| Carbon | Named tokens (4, 8, 12, 16, 24, 32, 48...); parents space their children with a stack | Token values and stacks adopted |
| Atlassian | 8 px base with half steps; small, medium and large ranges | Ranges adopted: 4-8 inside, 12-24 between, 32-48 for layout |
| Ant Design | 8 px base, 24 columns for 1440 px dashboards | Fixed gutters adopted. 24 columns rejected as too fine for a phone |

Fluent (4) and Atlassian/Ant (8) conflict on base unit. One 4 px scale is used, since it already contains the 8 px steps.

## Spacing
`--s1` 4, `--s2` 8, `--s3` 12, `--s4` 16, `--s6` 24, `--s8` 32, `--s12` 48. Nothing else.
- 4: label to value. 8: inside compact map panels, panel to screen edge. 12: between controls and list groups. 16: page margin and row padding. 24: before a new section, and page margin from 600 px.
- Pages and sheets are stacks: the parent sets the gap, components carry no outer margin.

## Type (system font, scales with the phone's text size)
| Token | At default size | Use |
|---|---|---|
| `--t-hero` | 44 bold | The center yardage only |
| `--t-title` | 34 bold | Page title |
| `--t-title2` | 22 bold | Sheet titles, key numbers |
| `--t-body` | 17 regular or semibold | Rows, buttons, text |
| `--t-sub` | 15 | Supporting text, compact controls |
| `--t-foot` | 13 | Captions. The map credit is the smallest text, at 11 |

Weights are 400, 600 and 700. Changing numbers use equal-width digits.

## Layout
| Width | Margin | Navigation | Content |
|---|---|---|---|
| Under 600 | 16 | Bottom bar | 1 column |
| 600-839 | 24 | Bottom bar | 1 column, 640 maximum |
| 840 and up | 24 | Side rail | 2-column lists, 4-column stats, 960 maximum |

On the hole screen the map fills the window. Controls sit at the bottom in portrait, and move to the lower right on wide or short screens so the hole keeps its height.

## Components
- Controls are at least 48 px (above Apple's 44, and on the 4 px grid). Rows are at least 56 px.
- Corners: 12 for controls, 16 for surfaces, full for map markers.
- One filled green button per view. Everything else is neutral. Destructive actions are red text, confirmed first.
- Lists use a chevron when the whole row opens something.

## Color and accessibility
- Light and dark follow the phone. Light has the most contrast in direct sun.
- Text is at least 4.5:1 on its own background.
- Color is never the only signal: under-par scores are circled and over-par squared, and position status is written out.
- The shot spread is a dashed white outline on the map, with any hazards inside it also named in words.
- Green slope arrows show steepness by length as well as color, and the overall fall is written out.
- Every sheet has a visible close button; tapping outside or pressing Escape also closes it.
- Every icon-only button has a spoken label. Sheets take focus, block what is behind them, and give focus back.
- Dragging always has a tap alternative: tap the map to aim. Reduced motion and increased contrast settings are respected.
