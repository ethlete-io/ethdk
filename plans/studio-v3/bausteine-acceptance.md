# Bausteine acceptance (Tom 21.12., Q3 ok)

Every split of a picked page (B1979 and later) is judged against these criteria. Tom's test-10 and every later
Bausteine change compare against them and against the reference list below.

## Criteria

1. **Sections:** every visible section of the page is exactly one element, named by its content.
2. **Repeats become components:** every structure on the page at least twice with the same build is one component;
   differences are inputs (title, image, progress), never copies.
3. **No near-duplicates:** two components that differ only in content are a defect (principle: never two parts
   for one job).
4. **SDK base, own look:** where the SDK has the thing (button, badge, carousel, picture, menu, field, scrollable
   ...), the part uses that SDK component and reaches the page's look through its API, by the styling ladder:
   tier 3 (inputs, public `--et-*` variables, one product-wide rule, custom slots such as a carousel with its own
   navigation) first; tier 2 (headless: SDK behaviour, product markup and CSS) only when the anatomy differs. The
   tier-3 default look is never enforced. Never rebuilt: a hand-built button, badge or scroll code is a defect. A
   product composition the SDK has no counterpart for is a product component, built from SDK pieces inside.
5. **Sensible size:** no component that only wraps one image or one text; no giant component that is really a
   section. Nesting is allowed.
6. **Names:** German, by role in the product, unique, no technical terms.
7. **No visible change:** before and after are pixel-equal (already checked by the split).
8. **Usable alone:** every Baustein looks complete and clean alone on the canvas.

Automatic checks (general, for every product, no tomflix rule): 2, 3, 5, 7, and 4 as "scroll container or
`cursor: pointer` outside an SDK host". 1, 6, 8 and the judgement part of 4 are Tom's.

## Principles that bind this

- Studio never predicts a layout: the reference list below is a test oracle for doc and Tom only. It never goes
  into a prompt, a check, a fixture rule or an example list that steers the agent.
- Rules live in the agent prompt plus one lean check that the agent fixes before Tom sees the result; a finding
  never becomes its own round or question.
- One part system, SDK first, what Tom sees is the design and the decision at hand.

## Reference: tomflix Startseite (ref-startseite, "Kinosaal mit Auswahl")

Source: `~/dev/studio-3-tests/ref-startseite/.ethlete/design/tomflix/pages/start/page.html` (adopted 20.12. 23:34).
Names are suggestions; a different fitting German name passes criterion 6.

### Elements (8)

| Element | Section |
| --- | --- |
| Kopfzeile | logo, nav Start/Filme/Serien, profile button |
| Bühne | hero (Leinwand) with title art, meta, text, actions, plus the pick of 3 highlights |
| Weiterschauen | heading + row of 4 scenes with progress |
| Neu hinzugefügt | heading + row of 4 scenes with a date badge |
| Merkliste | heading + row of 5 posters |
| Genres | heading with subline, 3 genre cards + "Weitere Genres", rows Krimi and Familie |
| Empfehlungen | "Als Nächstes im Saal": one large pick + list of 4 |
| Fußzeile | logo + line |

### Components (expected)

| Component | Count | Contents / inputs | SDK |
| --- | --- | --- | --- |
| Szene | 8× | landscape image, title art, optional progress, optional badge, info line | et-picture; badge via et-badge |
| Poster | 15× | poster image, title, meta | et-picture; et-card tier 2 if used |
| Abschnittskopf | 3× | icon + heading (Weiterschauen, Neu, Merkliste) | – |
| Genre-Fach | 3× | ambient light, stacked 3 posters, name, count | product component (Tom's example), et-picture inside |
| Genre-Reihe | 2× | title + poster row (Krimi, Familie) | row is et-scrollable |
| Highlight-Eintrag | 3× | thumbnail + label in the Bühne pick | part of the Bühne carousel navigation |
| Empfehlungs-Eintrag | 4× | thumbnail, title, meta, reason | et-picture |

One Szene, not two: Weiterschauen and Neu share the build; progress and badge are inputs (criterion 3).

### SDK use expected (criterion 4)

- Rows (`ks-band`, 6×): et-scrollable, tier 3 via variables or tier 2; never own scroll code.
- Bühne: the Leinwand with its 3-item pick is a carousel with its own navigation (custom slots, tier 3) or headless
  carousel (tier 2).
- Buttons (Weiterschauen, heart, profile): et-button, look via inputs/variables.
- Date badge ("heute", "gestern"): et-badge.
- Every image: et-picture.

### Not expected

- No component for single texts, single links or the 3 nav links; no component for "Weitere Genres" (once).
- No Fortschritt component (only a piece inside Szene; the SDK has no progress bar).
- No separate components for scene-with-progress and scene-with-badge.
