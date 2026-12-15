# How the code is laid out

The game is split into **rules** (plain TypeScript, no DOM or three.js, testable headless) and
**screens** (DOM and three.js, which call the rules and draw the result). Keep that line sharp:
anything that decides what happens in the game belongs in the rules, so the tests and the sims in
`scripts/` see it too.

```
src/
  main.ts            the geoscape screen: globe, command panel, clock; wires up the panels
  campaign/          campaign rules: the war, its people and its stores (no DOM)
  geoscape/          the world: geography, sun, biomes, blocs, cities; globe rendering
  base/              base rules (rooms.ts, layout.ts) and the base screen (screen.ts, baseView.ts)
  tactical/          battle rules (rules, map, battle, aliens, autoplay...), battle rendering and
                     the combat screen (screen.ts)
  ui/                shared screen code: DOM helpers, panels, fights started from the globe
  data/              generated map data (npm run build:geo)
  art/               painted art, shrunk for the game (webp); full-size originals are in the
                     project's art folder. Tech tree pictures go in art/tech/<id>.webp
                     (src/art/README.md, prompts in docs/art/prompts.md)
tests/               vitest, one file per system
scripts/             headless sims that play the real rules (sim-food, sim-autoplay)
```

## Which layer imports which

```
ui/, main.ts, base/screen.ts, tactical/screen.ts   screens
        │
campaign/                                 the campaign as a whole
        │
base/ rules, tactical/ rules, geoscape/ data and maths
```

Arrows point down only. Rules never import a screen, and `base/` and `tactical/` don't import from
`campaign/` (one exception today: `tactical/prologue.ts` uses the armoury's kit types). If two
modules need the same constant, it lives in the lower one.

## The campaign

`campaign/campaign.ts` holds the `Campaign` class: one clock, one purse, every base, person, run
and call. `campaign/save.ts` turns it into a save and back. The rules for each system live in their own module beside it, as
plain functions and tables the class calls:

| Module | What it holds |
| --- | --- |
| `staff.ts` | people, jobs, build skill |
| `tech.ts` | the tech tree: research projects, families and levels, what blocks each |
| `allocation.ts` | duties, and how firmly someone is held to them |
| `armoury.ts` | guns, armour, kit, loadout requests, the quartermaster |
| `scavenge.ts` | supplies, places, runs, the black market |
| `recruit.ts` | candidates, what they want, promises and loyalty |
| `sightings.ts` | sighting calls, travel, cars and fuel |
| `record.ts` | service records: what each person has done, and the roll of the dead and departed |
| `growth.ts` | learning by doing: what fights, jobs and runs teach, attribute ceilings, scars |
| `perks.ts` | when someone is offered perks, and which three (the perks themselves are in `tactical/perks.ts`) |

People's attributes and skills, and the formulas that turn them into every number about a person, are in `tactical/attributes.ts`, so the battle setups and the campaign share them. See `docs/design/attributes.md`.
Perks, and what each one does, are in `tactical/perks.ts`; their effects are worked out next to the numbers they change. See `docs/design/perks.md`.

The save format is `SavedCampaign` in save.ts. New fields are optional and `restore` fills them in
for older saves, so a player's war is never thrown away.

## Adding a feature

A new campaign system (say, interceptions):

1. Put its rules and tables in a new `campaign/<system>.ts`, as pure functions that take dice
   (`rand: () => number`) instead of calling `Math.random`, so tests can fix them.
2. Give `Campaign` the state and the actions the player can take (`checkX` returning a reason it
   can't be done or `null`, then `x` to do it). Advance it from `advanceTo`/`workDay` if it moves
   with the clock.
3. Add the state to `SavedCampaign` in save.ts as an optional field, write it in `toSave` and read
   it in `restore` with a default for older saves. A new kind of record takes its ids from
   `Campaign.ids`.
4. Write `tests/<system>.test.ts`.
5. Add a panel for it (below).

A new panel on the geoscape:

1. Add its button to the command panel and its modal to `index.html`, following the others.
2. Write `ui/panels/<name>.ts` exporting a function that takes the `Ui` and returns a `PanelSpec`:
   the element ids, `draw()` to fill it in, and `summary()` for the line beside its button.
   Helpers for lists, segmented buttons, "who goes" tick lists and send buttons are in `ui/dom.ts`
   and `ui/people.ts`.
3. Add it to the `panels` list in `main.ts`. It then opens, closes and redraws with the rest.

After any change to the campaign, a panel calls `ui.persist()` and then `ui.refresh()`, which
redraws the command panel and whichever panel is open.

A new kind of fight: the battle setups live in `tactical/prologue.ts` (`startPrologue`,
`startAmbush`); `ui/fights.ts` starts them from the globe, the combat screen in
`tactical/screen.ts` plays them, and the result goes back to the campaign.

Art: images in `src/art/` are imported like modules (Vite turns them into URLs, and the single-file
build inlines them). Battle portraits are picked in `tactical/portraits.ts`: a face per person by
gender, job and name, a picture per alien by race and rank. Gender (`tactical/gender.ts`) goes
with the first name rolled, is stored on the person, and never touches the dice; a new first name
must be added to its lists (a test checks). Shrink new art before adding it (people 256 px
square, aliens 400×600, webp quality 78) to keep the game small.

Each screen (geoscape, base, combat) takes over the page while it's open and hands back through a
small host interface (`BaseHost`, `CombatHost`), so a screen never reaches into another's state.

## Checks

```sh
npm run typecheck && npm test && npm run build
npx vite-node scripts/sim-food.ts       # food against headcount
npx vite-node scripts/sim-autoplay.ts   # autoplay doctrines against the aliens
```

A refactor shouldn't change what the sims print for the same seeds.

## Campaign checkpoints and playtesting

The browser storage adapter owns the primary and previous checkpoint. The UI asks
for confirmation before it loads a replacement and suppresses the departing page's
autosave during that reload. Keep the version-one fields optional when extending
saves. Room identifiers are persistent because farm progress refers to them.

For repeatable campaign events, set `campaign.random.state` to an unsigned 32-bit
seed before the first roll. The current position is saved as `randomState`.
Tests may still override `campaign.rand`. Tactical actions have their own dice.
Run `npm test -- tests/campaign-loop.test.ts` to exercise the opening, founding,
research, travel, combat resolution and reloads together.
