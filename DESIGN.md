# Free Birdie design specification

Apple's Human Interface Guidelines decide any disagreement. `tools/design.test.js` checks the measurable rules.

## What was taken from each system

| System | Its rule | Decision here |
|---|---|---|
| Apple HIG | 17 pt body text, 11 pt minimum, 44 pt controls, about 12 pt between bezelled controls, 4.5:1 contrast, larger text support, safe areas | Adopted as the base for type, touch, contrast and accessibility. Glass is for controls that float |
| Material 3 | Breakpoints at 600 and 840; bottom navigation when compact, rail when expanded | Adopted. Bottom bar below 840, side rail from 840 |
| Fluent 2 | 4 px base; also allows 2, 6 and 10 | Only the 4 px half step adopted |
| Carbon | Named tokens (4, 8, 12, 16, 24, 32, 48...); parents space their children with a stack | Token values and stacks adopted |
| Atlassian | 8 px base with half steps; small, medium and large ranges | Ranges adopted: 4-8 inside, 16-24 between, 32-48 for layout |
| Ant Design | 8 px base, 24 columns for 1440 px dashboards | Fixed gutters adopted. 24 columns rejected as too fine for a phone |

Fluent's 4 px base conflicts with the 8 px base of Atlassian and Ant. The app uses the 8-point grid, with 4 as the only half step.

## Hierarchy
Each screen has one thing to read first and one thing to press.
| Screen | Read first | Press |
|---|---|---|
| Courses | The course in the hero | Play here, or Resume round |
| Rounds, Stats | Last score, handicap | None: these are for reading |
| Hole | Yards to the center, then the suggested club | Enter score |

Only that button is filled green. Selected chips are black (white in dark mode) so they don't compete with it.

## Spacing: 8-point grid
`--s2` 8, `--s4` 16, `--s6` 24, `--s8` 32, `--s12` 48. `--s1` 4 is the one half step, for a label and its value. Nothing else.
- 8: between buttons, panel to screen edge. 16: page margin, row padding, between groups. 24: hero to content, and page margin from 600 px. 32-48: layout.
- Pages and sheets are stacks: the parent sets the gap, components carry no outer margin.

## Type scale (system font, grows with the phone's text size)
| Token | Size / line | Use |
|---|---|---|
| `--t-display` | 64 / 64 bold | Last score, handicap |
| `--t-hero` | 48 / 48 bold | Yards to the center of the green |
| `--t-title` | 34 / 40 bold | Hero title, stat numbers |
| `--t-title2` | 22 / 28 bold | Section and sheet titles, suggested club |
| `--t-body` | 17 / 24 regular or semibold | Rows, buttons, text |
| `--t-sub` | 15 / 20 | Supporting text |
| `--t-foot` | 13 / 16 | Captions. The map credit is the smallest text, at 11 |

Weights are 400, 600 and 700. Changing numbers use equal-width digits.

## Hero
Every tab opens with a real aerial of the featured course, edge to edge and under the status bar: the round in progress, else the closest public course, else the last one played, else Harding Park. Until a course's own photo arrives, the built-in one shows out of focus, so no course is shown under another's name. Hero text is white and always sits on a dark gradient.

## Layered glass
| Layer | Token | Where |
|---|---|---|
| 0 | `--bg` plus ambient light | Page |
| 1 | `--g1` | Cards. Tinted only: no live blur, since what is behind is already soft |
| 2 | `--g2` | Tab bar and map panels. Live blur, bright top edge, shadow |
| 3 | `--g3` | Sheets. Nearly solid, for reading |

Each higher layer is more solid. Glass never sits on glass, so buttons inside a panel are solid. Text on layers 2 and 3 passes 4.5:1 even over pure white or black. The map tools share one panel to keep live blurs few. Increased contrast and reduced transparency settings turn all of it solid.

## Tab bar and gestures
| Behavior | Rule |
|---|---|
| Floating pill | One glass bar. A highlight slides to the chosen tab and follows a swipe |
| Shrinks on scroll | Follows the scroll over 120 px, both ways, down to icons only at 48 px each. Settles to the nearer end when the finger lifts |
| Grows into a menu | The menu button opens it upward; the button becomes the close button |
| Hold for shortcuts | Holding a tab opens the same menu with that tab's shortcuts |
| Swipe between tabs | The next tab follows the finger. A short, slow swipe springs back |
| Drawer | Swipe right on Courses, or Menu, Settings and more. Pushes the page aside |
| Collapsing title | The hero title fades into a small glass title as it leaves the screen |
| Swipe back | Right on a sheet goes back one step, right on a hole panel leaves the round. Never on the map, where dragging aims and pans |
| Animated icons | Each acts out its meaning once when chosen, under 0.8 s |

Every gesture has a visible button that does the same thing. With Reduce Motion on, nothing animates.

## Ambient light
The hero photo, blurred until only its color is left, glows behind the page, so each course tints the app. It is decoration and never carries meaning.

## Layout
| Width | Margin | Navigation | Content |
|---|---|---|---|
| Under 600 | 16 | Floating bottom bar | 1 column |
| 600-839 | 24 | Bottom bar | 1 column, 640 maximum |
| 840 and up | 24 | Floating side rail | 2-column lists, 4-column stats, 864 maximum |

On the hole screen the map fills the window. Controls sit at the bottom in portrait, and move to the lower right on wide or short screens so the hole keeps its height.

## Components
- Controls are at least 48 px (above Apple's 44, and on the 4 px grid). Rows are at least 56 px.
- Corners: 16 for controls, 24 for surfaces, full for the tab bar and map markers.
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
