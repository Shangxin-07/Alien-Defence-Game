# Alien Defence

A brutal, turn-based alien defence game in the spirit of *UFO: Enemy Unknown* (1994).
Humanity is badly outmatched. The game splits between the **Geoscape** (a world view for
tracking contacts, building bases and managing the war) and **tactical combat** on the ground.

See [Campaign progression and country liberation](docs/design/campaign-progression.md) for the
planned expansion from one city to a global resistance network.

## From the first night to the shelter

Choose a home city, survival preset and first-night guidance. **Guided** starts with
eight hands-on prompts from your squad. Select a portrait, move the camera, preview
and confirm a step, reserve a shot, turn, help a civilian, kneel and end the turn.
Use **Centre** to recover a marked tile, **Review** for explanations or skip a step.
After the first turn, smaller tips take over. In Guided mode, the squad pauses
after significant events such as first contact, a bleeding wound or a threatened
civilian. Each topic pauses play once per campaign, including later manual battles.
**Continue** returns to the fight. **Tips only** switches to **Advisory**, which
shows advice without pausing. **Independent** leaves help available on demand.
**Field help** keeps previous topics at the top with a check mark. Campaign saves
remember the lessons covered. Reloading still restarts the battle at its checkpoint.

When you establish your first shelter in Guided mode, a survivor walks you through
the Armoury, converting the front building, planning a supply trip and waiting
for the team. The report shows what came back and what’s left in stores.
The guide follows your actual orders. Skipping a step leaves its First Week
task open. Calls and ambushes take priority. Use **Field manual → First Week**
to start or resume the shelter guide, including on an existing save.

The prologue uses the current squad to explain controls as you play. Use **Next tip** to move on,
**Hide** to fold tips away and **Field help** to look things up. A report, movement,
turning and reserving a shot can advance the tips in any order. You can still withdraw,
retry or skip the prologue.

Open **Field help** from a briefing or in combat for movement, rescue rules and
camera settings. Before starting the prologue, expand **Debug · Scenario testing**
inside Field help to change the district. This regenerates the battlefield.
Campaign panels have a **Help** button for their own rules. Close the dialog or
press Escape to return to your current selection.

After the first night, **Establish base** is the only city action. Founding is free.
The shelter opens with **Operations**. Start **First Week** there, or choose an activity
and a destination on the paused map. Cancelling returns to planning. Selecting a site
opens the team screen and does not dispatch anyone. The usual city shortcuts remain
available after founding. Construction and scavenging are always on the desk. Scout
and staff controls appear as the team needs them, or after two days. Answer a call
appears only for a live report. Use **Radio & vehicles** to check returning teams,
repair cars or wait up to one day. Check the food readout between waits.

## Survivor relationships

In **Staff & research**, expand **Relationships** under a survivor or a former team member.
People remember the first night, shared battles, trips, shifts together on active construction
or research projects, and medical care. Each pair progresses from acquaintances to trusted
partners, friends and close friends. Team selection flags trusted partners. Advisers recall
shared experiences and may speak about friends who never came back. These ties leave combat
stats and loyalty unchanged.

There are 28 portraits. Existing faces stay assigned, and recruits avoid reusing a departed
survivor's portrait while alternatives remain. Older saves begin tracking relationships
from their next shared experience.

## Field manual

Open **Field manual** from City command or the Geoscape. The clock waits while you read.

- **Advice** shows current calls and shortages first. Open a warning to take the
  instructions into the relevant screen. Quiet a warning for the day, or mute reminders
  and check the list when you choose. New calls and running out of food have their own alerts.
- **First Week** suggests one lesson at a time. Check kit and stores, finish a supply run,
  convert the front building, start staffed research, scout and handle a call. Review
  Local trust after a response, then choose tomorrow’s priority from the shelter report.
  The guide remembers work done early. Trips count on resolution even after a retreat.
  Pause anytime. There is no seven-day deadline.
- **Reference** searches for all the words you type. Try “reaction TU”, “bleeding” or
  “liberation”. Your current advisers introduce their subjects. Field notes cover absences.

Progress, reminder settings and handover notifications are saved separately per campaign.

## City missions

Check the call in **Sightings** before sending a team. A new city's first report is a
standard sighting. The first week brings at most one report. The daily chance starts
at 4% after the first midnight and rises to 32% by the end of the week, then reaches
40% after 15 days. Daily trip and patrol risks start at 40% of normal and return
to normal on the seventh midnight. Trip estimates account for each day separately.
The second is **Last bus out**. After that, calls rotate in shuffled groups.

- **Last bus out** brings overwhelming opposition. Move alongside civilians, then give them
  time to board. Rescuers must be conscious on the turquoise pickup tiles when the bus
  leaves at the end of turn eight. **Extract team** leaves immediately. Every civilian aboard
  counts, even if the squad is lost. Autoplay prioritises nearby people and an early exit.
- **Investigation** traces a scout through two neighbourhoods. Arrive within eight hours to
  gather reports even if the scout has moved on.
- **Infestation** pits you against four aliens. Clearing them makes a larger dent in activity.
  Ignoring or losing the fight lets the infestation spread locally.
- **Command raid** targets the crested leader. Once the leader is down, **Extract relay**
  earns a power cell and disrupts local activity. Only full clearance helps reopen services.

Evacuations and infestations stay at the site for the full eight-hour response window.
Sightings, raids and investigations can go cold earlier.

## City recovery

**City recovery** appears after a scouting trip or response, when a contacted area
begins recovering, or after a week. You can also choose **Recovery** in a neighbourhood's
threat report. A victory or a quiet one-day patrol establishes contact. Keep activity low for
three consecutive days, then invest three scrap. Prioritise the kitchen for food, the clinic
for medicine or the salvage yard for spare parts. The other districts supply fuel, chemicals
and ammunition. Each service delivers every seven working days. Respond to warnings to keep
services running. Suspended services reopen for free after three quiet days.

Patrol teams can encounter aliens. Sending a patrol leaves distress calls unanswered unless
you also dispatch a response team. Evacuating civilians earns trust even if the alien escapes,
but a withdrawal leaves the streets dangerous. Restoring all six services is an independent local goal.

## Community service

Open **Local trust → Community service** or select a neighbourhood in **City recovery**.
After contact and three quiet days, residents can accept help even before their service is
repaired. Open services qualify too. A distress call, active encounter or service warning
puts work on hold. No exact threat score is revealed.

- Send one worker for a day to earn two trust. Projects use construction assignments and
  are available every three days across the city. If conditions turn dangerous, the worker
  returns without earning trust and you can try elsewhere.
- Donate five food for one trust or two medicine for two trust. Each resource has a separate
  seven-day citywide limit shared by manual and automated deliveries.
- Auto-donation is optional for each resource. Farms, kitchens and clinics build up a surplus
  after daily needs. Existing stock and purchases alone never trigger it. Deliveries go to
  the first eligible area. Adjust reserves in the same panel. The defaults protect seven
  days of food for everyone and five medicine, plus promises and medikit refills. Medicine
  donations pause if someone is too wounded to work.

All three activities count towards recognition. The shelter requests available below zero
trust remain available even when every area is unsafe.

## Government recognition

At **40 local trust** the city government approaches you and Reclamation begins. Any number
of services can be open, including zero. The clock pauses for the announcement. You receive
$1 million immediately and every 30 days from that date. The first grant is automatic and
cannot be repeated by losing and regaining trust. Older saves already at Proven qualify on load.

Scavenging now offers government supplies at half the standard market price with no price
increases. Hire a specialist by role for $100,000 in Recruitment. Each hire needs a daily ration.
Keep answering calls, restoring services and fighting the remaining aliens. Use Geoscape to
survey the world and City command to return.

## Regional operations

Once recognised, open **Regional operations** from City command or the Geoscape. A nearby
town needs help at its transit depot. The council supplies transport and the request stays
open until you dispatch a team. The trip takes several hours. Leave enough people at
headquarters to respond to home city calls.

Evacuate at least one civilian to earn a basing agreement. If you fail, try again the next
day. The town has its own activity estimates. Evacuation saves lives without clearing aliens.
Further requests arrive five days after each success. Town trust starts at zero and
tracks rescues, civilian losses and responses separately. Older campaigns keep their
existing city trust. Town volunteers join headquarters until a regional base is open,
then join that base. The town's name and location are stored in your save.

You can spend $600,000 to establish a second base there. Use Staff & research to transfer
people or select the new base when hiring. Transfers take the full road journey in
either direction. Travellers cannot work or deploy until they arrive. Bed promises
require an available bed at the recruit's own base. Both bases share money and supplies. A local
team reaches the depot in 30 minutes and earns $75,000 for each successful response.
The town is fictional and uses the starting city's political bloc. Other sites remain closed.

## Political map and liberation

After recognition, select **Political map** from City command or the Geoscape. Click a
country on the globe or choose it from the list. **Nearest unknown** finds a new target
near headquarters. Toggle bloc borders to see the larger alliances.

**Scout remotely** uses local contacts and reports at the next campaign day boundary.
Advance the clock to receive the report. One survey and one national operation can be
active at once. Earlier saves start with a grey map. Hatching means intelligence is at
least ten days old. Refresh the assessment before deploying.

| Colour | Last verified state | Next objective |
| --- | --- | --- |
| Grey | Unknown | Gather evidence |
| Red | Occupied | Evacuate civilians to restore a foothold |
| Orange | Contested | Disrupt the command squad |
| Yellow | Resisting | Eliminate the stronghold |
| Green | Secured | Clear the last lead and survey again |
| Blue | Liberated | Local authorities take over |

Domestic operations need no invitation. For foreign deployments, earn the regional town's
agreement and keep home trust at 20 or above. Request an invitation, then dispatch within
three days. A successful mission earns permission for repeat operations. Your partners
provide transport from either base. Home calls continue while your team travels.
Civilian losses reduce national trust. If it falls below zero, send five food through
local partners once per day to recover up to two points.

Verify liberation with a fresh survey after the last mission. Your home country also needs
the regional base and at least one operating city service. Each foreign country you help
liberate adds $50,000 to the 30-day grant. Already peaceful countries count towards global
clearance and provide no funding. Permanent foreign base agreements remain planned.

## Status

The geoscape, base building and the first tactical battle run as one game on one page, with one
campaign clock and one budget.

**A new campaign opens on the Geoscape.** Pick a marked city or use the Home city list,
then select **Start prologue**. The opening battle takes place there at night. Something came down in the junction, and four people who were in the wrong
place (a police officer, an army reservist, a security guard and a paramedic) are hiding in a
building while a single alien hunts them. Turn the tables: kill it, or knock it out with the
police officer's stun baton and take it alive, and take its tech. A live capture brings home the
alien, its plasma pistol and the implant it tracked you with; a kill brings a corpse and the
pistol; running or dying brings nothing.

**City command** opens after you play or skip the prologue. Establish one free hidden base in
your chosen city. Use the street schematic to open the base, send scavengers, scout or answer
a sighting. The command panel lists all sites and calls and lets you replay the prologue.
The grey Geoscape button explains the city limit until recognition.
The city update clears version one browser campaigns and their backups on startup.
Version one files cannot be imported.

- **Survival** defaults to Hard. Four people have four days of food before any rescue gifts.
  Supported and Desperate change the opening stores and daily scouting chance. Funding starts at government recognition. Scavenge for supplies and sell scrap for half its building value
  in the black market. Scouts prioritise essential supplies as known stocks run low.
- **Rescue civilians to recruit.** A survivor may share three food, contribute $15,000 or
  volunteer. At least one person offers to join within every five rescues. Review offers in
  Recruitment before committing another daily ration. Replaying the prologue gives no extra aid.
- **Local trust** shows the last 12 reports. Earn one point per rescue, one for clearing a
  threat and one for a genuine response, even if the squad is lost. Ignoring a reachable
  call costs two points. An alien killing a civilian costs one point per death. If a civilian
  is threatened, help them or stop the nearby alien before ending your turn.
  Below zero, offers dry up. Relay shelter requests once a day to recover. From zero you are
  Unproven. Trusted (20) brings a 35% weekly chance of an applicant. Proven (40) raises it to 60%.
- **Threat reports** show estimates for six neighbourhoods. Choose **Scout area**, pick a
  team and send them out. A completed search assesses the area even if it finds no supplies.
  Supply teams, patrols and battles also provide evidence. At Trusted, residents share broader
  reports. At Proven, contacts report more often and you can compare recent trends.
  Estimates go stale after four days and become Unknown after ten. The colours indicate
  estimated alien activity, with Low, Guarded, Elevated, High and Severe bands. Even a
  strong assessment leaves uncertainty. Clearing a fight reduces activity locally.
- **Survivor advisers** in City command brings up ten subjects. Click a face to read
  their advice and open their service record. Background, skills, duties, perks and
  experience decide who leads. A challenger needs a lead of more than five points
  to take over. Choose a name to keep someone in charge, or choose Automatic.
  Deputies cover injuries and deployments. If nobody can speak, field notes still
  give the essential instructions. Mute alerts to keep handovers in the log only.
- **The survivors become your first staff.** Whoever walked out (wounds and all) moves into
  your first base. If nobody did, a local volunteer steps in. In
  **Staff & research** in city command, put each person on research, construction or rest. Anyone
  can do any job: fewer people makes everything slower, never impossible. Research works on one
  project at a time, at about a point a day per person (each has a random aptitude of 80–120%), and
  labs at their base add half again. Builders bring their base's construction forward a quarter of a
  day each per day. Anyone under half health rests and heals a point a day. The first projects come
  from the night itself (debrief, the crash site, alien alloys) and from what you brought home (the
  plasma pistol, an autopsy, interrogating a live captive once you have alien containment, the
  tracking implant).
- **Route preview.** Rest the pointer on a tile and the route there is drawn after a delay you
  set with the Route preview slider (1–6 seconds, default 2, or off). The tiles you can reach are
  always tinted.
- **Everything runs on stats.** Each person has time units, health, accuracy, reactions,
  bravery, melee and armour, varied a little per person. Moving costs 4 TU a step, 6 diagonally,
  more through doors and rubble; turning costs 1 TU per 45°; kneeling 4, standing 8. Snap, aimed
  and auto shots cost a share of your full TU and multiply your accuracy, and kneeling steadies it.
- **Shots are traced.** A miss flies off somewhere near the target and can hit someone else;
  cover on the line (cars, crates, windows, trees) soaks up shots, more so if the target is kneeling
  right behind it. Damage rolls 0–200% of the weapon's power, minus armour.
- **Reaction fire, like the original.** TU you don't spend carry through the enemy's turn. When
  someone moves or shoots in view of an enemy, the one with more reactions × share of TU left
  gets to fire first.
- **Light follows the globe.** A fight is fought in whatever light the geoscape shows at that
  city when it starts: day, dusk, dawn or night, from the sun's height there. People see 9 tiles
  at night and 14 at dusk or dawn, further under the street lights, and 20 by day; the aliens see
  20 in any light. In the dark, firing gives your position away. The prologue is always night.
  You only see what's in front of you (a 90° cone).
- **Brutal**: big hits leave you bleeding a point a turn until a medikit stops it, friends dying
  drains morale and frightened people freeze. The alien has a plasma pistol that often kills in one
  hit, heals slowly, senses anyone within 12 tiles through walls, hunts the last noise it heard and
  breaks off to hide when badly hurt.
- **City maps** are generated per city: a crossroads with four blocks of buildings, alleys, car
  parks and parks, with rooms, doors, windows, cars, street lights (some out) and a crash site.
  The geoscape biome under the city dresses it: snow, sand, palms, pines or plane trees.

- **The clock starts with your first base.** Construction in every base moves on at each day
  boundary, at whatever time speed the geoscape runs. When something finishes, fast time drops
  back to a crawl so you notice. Time stands still while you're in a base, and its `+1 day` and
  skip buttons move the whole campaign on.
- **Your bases on the globe**: markers (dashed for covert bases), working radar shown as a ring
  of its real range, and a base list with cover, radar and construction at a glance. Pick a
  base from the list or its marker to go into it, and `Geoscape` brings you back.
- The campaign saves in the browser.

The geoscape: a stylised 3D Earth you can spin and zoom.

- **Terrain biomes** painted on the map. Each biome is a tactical map family, so the ground
  under a crash site decides what the battle looks like: polar ice, tundra, boreal forest,
  temperate, grassland, savanna, desert, jungle and mountains.
- **Major cities**: megacities at every zoom, more as you zoom in. They glow on the night side.
- **Post-war blocs**: after the last war the old countries were merged into 16 blocs with
  smoothed borders (the funding nations). Borders and bloc names fade in as you zoom in.
- **Day and night** driven by a game clock using the original's time speeds.
- Hover for terrain and territory, click to survey a site.

Base building: dig out a base on an 8×8 grid over four levels, the
surface plus three underground.

- **Two kinds of site.** The first base is covert, in a city block. It starts as a single front
  building with no way down: convert it into an access point (a lift inside the building) before
  you can dig. The rest of the surface is already built on: clearing a building costs money and
  **cover**, and so does anything you put up in plain sight. Underground is never seen. Remote bases
  start as just the access lift on open ground, with no cover to lose.
- **Base types come from what you build.** Labs and containment count as research, workshops and
  stores as manufacturing, radar as surveillance, and hangars, missile batteries and medical bays as
  military. When one role holds 40%, 60% or 80% of that floor space the base becomes a specialist
  and gets +10%, +20% or +30% at that job. A mixed base gets nothing.

- **Rooms** of different sizes: hangars, radar and missile batteries need open sky; geothermal
  plants and alien containment need rock overhead; everything else goes anywhere. Press `R` to
  rotate a room.
- **Tunnels and lifts** carry people. Rooms only open onto tunnels and lifts, never onto each
  other, and a room works only if there's a route back to the surface lift. Lifts stacked on top
  of each other link the levels, and a new level starts from a lift under an existing one.
- **Power**: geothermal plants run hotter the deeper they are. When demand outruns supply the
  newest rooms go dark first.
- **Brutal economics**: digging deeper costs more, construction takes days, and demolition
  refunds nothing. The base saves in the browser.

## Saving and recovery

Open **Saves** in the prologue briefing or on the Geoscape or in city command. **Save now** records the
current campaign in this browser. **Restore backup** offers the previous distinct
checkpoint. Check the date, time and staff count before confirming. A checkpoint
records the campaign, so an interrupted battle restarts at the encounter.

Use **Export file** before moving to another device, browser or address, or to keep a
checkpoint indefinitely. Use **Import file** to load that JSON file. If a stored save
cannot be read, automatic writes stop. Download the original data before choosing a
replacement. If another tab has changed the save, export any progress you want to
keep and reload before continuing.

New sightings interrupt base waits and pause the clock. Use **Resume 5s** to restart safely.
Saves, Sightings, Local trust and Threat reports also pause time while open. Check the food estimate in the
base header before skipping ahead. It counts full days at the current headcount,
without assuming any future harvests or scavenging.

## Running it

Needs Node 20 or newer.

```sh
npm install
npm run dev        # local dev server with hot reload
npm test           # unit tests
npm run build      # production build into dist/
npm run build:single  # one self-contained HTML file in dist-single/, handy for sharing
```

Controls: drag to spin, scroll or pinch to zoom, arrow keys and `+`/`-` also work. Click the
globe to survey a site for a base.

In battle: click or tap one of your people to select them, then a tile to move (on touch, tap
once to preview and again to go). Click the alien to line up your best shot, or pick Snap, Aimed or
Auto (`1`/`2`/`3`) and then a target. `B` stun baton, `H` medikit, `F` turn to face, `K` kneel,
`N` next unit. Drag or hold `W`/`A`/`S`/`D` to pan, right-drag or `Q`/`E` to turn the view, scroll or pinch to zoom.
Battle maps have four levels (cellars, the street and two floors above): ▲/▼ by the view
buttons, `[`/`]` or Page Up/Down look at another level, and everything above it is lifted off.
Walk onto stairs (8 TU a storey) or a lift (6 TU) and on to the floor you want; a level button
turns red when one of them is in view up or down there.

In the base view: drag to turn, scroll or pinch to zoom, `[`/`]` or Page Up/Down to change level,
`R` rotates, `X` selects demolition, left-click confirms and right-click or `Esc` returns to inspection. On touch screens, tap once to preview
a spot and again to build.

## Layout

How the code fits together, and where to put a new feature, is in
[docs/architecture.md](docs/architecture.md).

- `src/geoscape/geo.ts`: lat/lon maths and sun position
- `src/geoscape/clock.ts`: game clock and time speeds
- `src/geoscape/biomes.ts`: biome types and the rules that place them
- `src/geoscape/blocs.ts`: the 16 blocs, territory lookup
- `src/geoscape/cities.ts`: major cities
- `src/geoscape/mapTextures.ts`: draws the map, night lights and border textures
- `src/geoscape/globe.ts`, `labels.ts`, `baseMarks.ts`, `orbitView.ts`: rendering, labels, base
  markers and camera controls
- `src/campaign/campaign.ts`: the campaign: shared clock and funds, site surveys, founding bases, staff, research
- `src/campaign/save.ts`: the save format, and upgrading saves from older versions
- `src/campaign/storage.ts` and `src/ui/saves.ts`: checkpoints, recovery and file transfers
- `src/campaign/travel.ts` and `src/campaign/care.ts`: timed responses and daily healing
- `src/campaign/staff.ts`: people, jobs and the research projects
- `src/campaign/allocation.ts`: duties and how firmly someone is held to them
- `src/campaign/armoury.ts`: guns, armour and kit, loadout requests, the quartermaster and kit warnings
- `src/campaign/scavenge.ts`, `recruit.ts`, `sightings.ts`: supplies and runs, recruits and promises, sighting calls and cars
- `src/main.ts`, `src/base/screen.ts`, `src/tactical/screen.ts`: the geoscape, base and combat screens
- `src/ui/panels/*.ts`: the panels opened from the geoscape (staff, allocation, armoury, scavenging, sightings, recruitment)
- `src/ui/fights.ts`: starting the prologue and ambush fights from the geoscape
- `src/tactical/rules.ts`: stats, weapons, TU costs, accuracy and damage
- `src/tactical/map.ts`: the battlefield grid and its levels, stairs and lifts, line of sight and pathfinding
- `src/tactical/battle.ts`: turns, actions, reaction fire, bleeding, morale and the alien's AI
- `src/tactical/cityMap.ts`: the city map generator and its per-biome looks
- `src/tactical/prologue.ts`: the opening battle, the survivors and what they can bring home
- `src/tactical/view.ts`, `camera.ts`: battlefield rendering and camera controls
- `src/base/rooms.ts`: base facilities, costs and power
- `src/base/layout.ts`: the base grid, placement rules, tunnel connectivity, power, construction,
  city cover and base specialism
- `src/base/baseView.ts`, `baseCamera.ts`: base rendering and camera controls
- `src/data/*.json`: coastlines and bloc shapes, generated by `npm run build:geo`
  (edit the bloc membership lists in `scripts/build-geo.mjs`)

## Tech

TypeScript, [three.js](https://threejs.org) and [Vite](https://vitejs.dev). Coastlines are from
[Natural Earth](https://www.naturalearthdata.com) (public domain) via `world-atlas`.
