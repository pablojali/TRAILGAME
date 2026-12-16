# Race seen from behind: demo (24 November 2026)

A prototype of the race screen seen from behind the runner, from the owner's brief. Since
7 December 2026 (owner: one way only, everything else cleaned out) the scene is the owner's
eye-level picture in three layers: the sky and far hills still, the tree line coming nearer slowly,
the trail growing and starting again every few metres. Over it the engine draws only the aid
station, four rivals and the player, at 50% of the screen's height. It is a separate screen and does
not touch the game's races.

## How to run it

- In the game: open **`/race-demo`** (for example `http://localhost:5173/race-demo` with
  `npm run dev`, or the same path on a preview deploy).
- On a phone on the same network: `npm run dev:lan`, then open the address it prints, followed by
  `/race-demo`.

**Debug panel (top left):**
- **Speed:** the player's speed in m/s; 0 stops the runner (and the picture).
- **Run to the aid station (6 s):** plays a segment (see below); **Leave the aid station** runs on.
- **Picture loops every … m:** how many metres run before the trail's picture starts again (5 m).
- **fps:** frames per second, measured by the view.
- **Hide:** folds the panel away.

Fixed (owner, 7 December 2026): the scene (no other ground, no forest, no clip), the runner at 50%
of the screen's height (from the top of the head to the bottom edge, which cuts the legs at
mid-thigh), and four rivals (`DEMO_RIVALS`), men and women in turn, who come and go.

## Segments and aid stations

Owner, 28 November 2026: in the game this view plays between two aid stations, in place of the
race clips (`RaceClipPlayer`), with the rivals that are close at that point of the race. A segment
lasts **6 seconds** (`SEGMENT_SECONDS`): the runner runs at its speed, then brakes evenly over the
last 1.8 s (`BRAKE_SECONDS`) and stops beside the aid station's table, which the view then holds
until the aid-station report takes over. The last segment will end at a finish arch instead.

- **State:** `RaceViewState.aidStation` is `{ ahead, label }`: the metres from the player to the
  stop beside the table, and the sign's text (`PA 1`). The demo's `RaceSimulation.startSegment()`
  works it out from the speed; the real race will give the same thing.
- **Drawing (`aidStation.ts`):** on the right of the trail a tent with a table and a volunteer, on
  the left a sign with the label. The runner stops 1.6 m short of the table's front, so the whole
  aid station shows ahead.
- **Art:** coded drawings until the owner's cut-outs exist (transparent, golden-hour light):
  `scene/aid-tent` (tent with its table, from the front or slightly from the side; 2.5 m tall,
  standing on the right of the trail), `scene/volunteer-1` (1.7 m), `scene/aid-flags` (the sign or
  flags on the left, 2.2 m). Each is cut to its drawing, so margins do not matter.
- **Sponsors (owner, 29 November 2026):** `aidStation.sponsors = { main, second }`, to be set per
  race in Trail Studio. The main sponsor goes on the tent's valance, the second on the table's
  cloth. A sponsor with a logo at `scene/sponsors/{name in lower case, words joined by -}` (e.g.
  `scene/sponsors/agua-andina`) shows the logo, fitted; otherwise its name in bold letters. On the
  owner's tent picture (29 November 2026: a black pop-up tent with its table, food and two
  volunteers) the areas are four-cornered, in perspective (`TENT_ART_ZONES`, fractions of the
  picture cut to its drawing): the valance across the roof's front and the front of the tablecloth,
  both plain black, with the sponsors in white. The engine draws a sponsor flat and lays it on the
  area in thin strips that follow its edges. The picture stands 3.2 m tall, its middle 1.3 m right of
  the trail and 1.8 m on from the table's front, mirrored so its table faces the trail (owner:
  as drawn, it faced away; the sponsors still read the right way round); with it, no coded volunteer is drawn. If the picture
  changes, the areas must be measured again. The
  demo shows the placeholders "Main sponsor" and "2nd sponsor".

## How it is built

Everything is in `src/features/race-demo/`. It uses plain 2D canvas, with no new library.

| File | What it does |
|---|---|
| `types.ts` | The state the view draws: `{ speed, runners: [{ id, gapMetros, appearance }], player: { appearance } }`. |
| `projection.ts` | The pseudo-3D camera. scale = FOCAL / z; a rival's z = player's z − gap; things fade in from the horizon and out near the lens. The camera's height and the player's depth follow from the framing (where the head sits and where the bottom edge cuts the legs); its horizon is the picture's. |
| `eyeTrail.ts` | The scene's layers: where they go on screen, how much the trail and the tree line have grown at a distance run. |
| `sceneArt.ts` | Prepares the three layers once (and the trail's copy with faded edges). |
| `world.ts` | Rivals as drawn: they ease their gap, keep a side of the trail and fade in and out. |
| `runnerRig.ts` | **Animation only:** a pose from a stride phase that follows the speed: which drawn frame to show (one per quarter stride), the bounce and the hip sway. |
| `backSprites.ts` | The runner's art: finds each layer's pictures per frame (mirroring frames 1 and 2 for 3 and 4), and puts each look together once per size, so a runner costs one picture per frame. |
| `drawRunner.ts` | **Drawing only:** draws a runner from behind from a pose: the art's frame moved by the bounce and sway, or coded shapes while there is no body art. |
| `aidStation.ts`, `decorArt.ts` | The aid station: the tent, volunteer, flags and sponsors (the owner's cut-outs, else coded drawings). |
| `raceView.ts` | The engine: the frame loop; the scene's layers, then the aid station, rivals and player sorted by depth, then the light. |
| `RaceView.tsx` | The React component. It reads its state from a `source()` function once per frame, so React does not render each frame. |
| `simulation.ts` | The made-up race for the demo. The real race simulation replaces it by giving `RaceView` the same state. |
| `RaceDemoScreen.tsx` | The `/race-demo` screen and its debug panel. |

**Performance:** the scene is three pictures (four while the trail's next start fades in) and up to
six runners a frame; the canvas is drawn at no more than 1.5× pixel density (`maxPixelRatio`).
60 fps in the headless test browser at phone size.

## Where the final art goes

Drop files into **`assets/race/back-view/`**, as `.webp` or `.png`, with the names below. A file
that exists replaces its placeholder with no code change. One that does not exist keeps the coded
drawing.

### Scene

Three layers, all the same size (1080 × 1920, 9:16), laid one over the other with the trail's
vanishing point on the horizon (`EYE_VANISH` in `eyeTrail.ts`; for the current layers (580, 830)):

- **`scene/eye-back`:** the sky and far hills, opaque. Still.
- **`scene/eye-treeline`:** the forest at the horizon, cut out (transparent around it). It comes
  nearer at 8% of the trail's pace (owner, 1 December 2026: a quarter was dizzying) and eases back
  while the trail's next start fades in, so it never jumps.
- **`ground/eye-trail`:** the trail and its sides from a runner's eyes, see-through above. It grows
  from its vanishing point, as the ground does when one walks toward it: over 5 m run (the panel's
  "Picture loops every" changes it) it grows 1.5 times, which moves the ground 15 m ahead exactly as
  far as the runner ran, and then starts again, the next start (with its edges faded, so they never
  show as lines) fading in over the last 30% of each cycle. Faster running loops faster; standing
  still, it stops. It is not real motion, only its feel: the near ground moves a little slower than
  it should, the far ground a little faster.

The engine's horizon is the picture's, so the layers are cut as little as can be. They are only
scaled, never stretched: as small as covers the screen, so on a tall phone the sides are cut, and on
a wide screen the top and bottom. The trail runs straight. While a layer loads, plain colours.

**Guide for new layers** (1080 × 1920): horizon and vanishing point at (540, 768), 40% (then
`EYE_VANISH` changes to match); sky and hills opaque down to y = 820; trees from y = 620 (tops) to
800 (foot); the trail see-through above about y = 700; nothing important outside x = 97 to 983
(tall phones cut the sides).

**No longer used** (7 December 2026; the files stay until the owner removes them in Trail Studio):
`decor/*` (pines, bushes, rocks, grass), `ground/meadow`, `ground/trail`, `ground/photo-trail`,
`scene/mountains`, `scene/sky`, and clips in `video/`.

### Runner, seen from behind

Owner decisions of 24 November 2026: **drawn frames stacked in layers**, like the avatar of the other
screens, instead of coded body parts.

- **Canvas:** every layer is a transparent picture on one **1024 × 1536** canvas, drawn in its place,
  stacked with no offsets. The spine's axis is at x = 512 and the feet stand on y = 1440; the runner
  is 1390 px tall from the top of the head to the ground (1.75 m in the view).
- **Frames:** the owner draws the first half of a stride, the game mirrors it for the second half:
  - **3 drawn frames** (owner's art of 24 November 2026, a compact trail-running swing with the
    hands low): 1 left fist forward at the waist, the left heel up; 2 the left foot coming down and
    forward; 3 the arms crossing, the left foot landing and the right one pushing off. Then 4 to 6
    are 1 to 3 mirrored.
  - 2 drawn frames also work (4 in all); 4 or more drawn frames are the whole stride, not mirrored.

  The frames share the stride evenly. The trunk, head and shorts are the same in every frame: only
  the arms and legs change. The code adds the bounce (lowest at frames 1 and 4) and the sway by
  moving the whole picture.
- **Layers, back to front:** body → shoes → shirt → pack → hair. A layer with `_f1`, `_f2`… has a picture per
  frame, as many as the body; without them one picture serves every frame (a tank top, a
  pack, the hair) and is not mirrored.
- **Feet:** shoes are a layer of their own (owner, 26 November 2026), one picture per frame like a
  shirt with sleeves. The player's feet are below the screen's edge, so they show on the rivals.
  The demo gives each rival a pair of their sex from `runner/footwear`, so every pair the owner
  uploads shows. Linking each pair to the equipment's shoes (`starter-shoes`…) comes with the game.

| Key | What | Per frame |
|---|---|---|
| `runner/bodies/{men\|women}_body_tone{n}_f{1,2,3}` | Bald, shirtless body with shorts | Yes |
| `runner/footwear/lvl{L}_{men\|women}_shoes(_{NN})_f{1,2,3}` | Shoes, uploaded in Trail Studio › Avatares as `…_shoes_back_f{n}.png` (`_{NN}` when a level has more than one model) | Yes |
| `runner/clothing/{shirt file}` | A shirt, named by level (`lvl3_men_shirt`) | Sleeves: `_f1`, `_f2`. Tank top: one |
| `runner/accessories/{pack file}` | A pack, named by level (`lvl1_men_back`) | No |
| `runner/heads/{head file}` | The hair seen from behind, named by level and tone (`lvl1_men_head_tone3`). It carries the nape and ears in that skin tone, so it fits that tone's body | No |

**The hair follows the head.** The hair is one picture, drawn on the body's frame 1. In each frame
the game finds the top of the body's head and moves the hair down by as much as the head moved
(owner, 26 November 2026). So the body's head may bob with the shoulders, and every hairstyle follows
it without a picture per frame. Shirts and packs, which follow the trunk's shape, have one picture
per frame.

While a skin tone has no body, another tone (then the other sex) stands in. A shirt, pack or hair
with no art is left out. With no body art at all, the coded runner is drawn.

**Names (owner, 26 November 2026):** one model per level, so there is no design number (`_01`)
in the names any more. Trail Studio uploads with `_back` at the end of the name
(`lvl1_men_head_tone3_back.png`) and stores it without it.

**In the game now:**
- `runner/bodies/men_body_tone1_f1` to `men_body_tone4_f3`: the owner's men's bodies in the four skin
  tones, three frames each (26 November 2026), with the same silhouette in every tone, so one shirt
  fits all four. The trunk is still between frames; in `_f2` and `_f3` Claude moved the head and neck
  down 4 to 7 px (cut at the neck, blended) so the top of the head stays where it is in `_f1`.
  On 28 November 2026 Claude filled a few white specks (a thumbnail on the fist of tones 1 and 2,
  dots between the toes of tone 1) with the skin around them.
- `runner/heads/lvl1_men_head_tone3`: the level 1 hair in tone 3.
- `runner/clothing/lvl3_men_shirt_f1` to `_f3`: the level 3 tank top, one per frame. Claude moved
  `_f3` up 14 px to fit the bodies above (it was drawn on an earlier tone 3 whose trunk dropped) and
  cleared a few stray pixels left by the cut-out.
- `runner/bodies/women_body_tone1_f1` to `women_body_tone4_f3` and
  `runner/clothing/lvl2_women_shirt_f1` to `_f3`: the owner's women's bodies and a tank top (26
  November 2026), used as uploaded; the women's hair is being redone by the owner.
- `runner/footwear/lvl1_women_shoes_f1` to `_f3`: the women's level 1 shoes, with socks (26
  November 2026); they fit the four tones.
- 28 November 2026, from Trail Studio: men's shirts `lvl1` and `lvl2`, women's shirt `lvl1`; men's
  shoes `lvl0` and `lvl2`, women's shoes `lvl0`, `lvl2` and `lvl3`, three frames each, used as
  uploaded.
- `runner/accessories/lvl{1,2,3}_{men,women}_back` (and `_f1`): the owner's hydration packs, one
  picture per sex and level that fits all three poses (29 November 2026). A layer with only `_f1`
  uses it in every frame, unmirrored, like a picture with no `_f`; one with fewer frames than the
  body uses the nearest earlier frame. Two rivals of each sex in three wear a pack, going round that
  sex's packs so each is on someone; a sex with no pack of its own borrows the other's (`packKits`,
  `packAt`). Claude removed a few stray pixels below the level 2 packs (owner's OK, 29 November 2026).
- Owner, 30 November 2026: the player wears the first men's pack; women rivals wear the owner's
  hair for their skin tone (`headFor`, going round the hairs of that tone); men rivals still run
  bald.
- The demo's player is tone 3 with the hair, the level 3 tank top and the first men's shoes. The
  demo runs four rivals (owner, 7 December 2026: three or four, no more), men and women in turn,
  close ahead in a staggered line at first. Each wears the next shirt and the next pair of shoes of
  their sex, going round the kits uploaded (with four rivals not every kit shows).

**Appearance ids:** the demo's rivals still carry placeholder ids (`red`, `short-dark`…) with no
art. When this view is connected to the game, the appearance will use the avatar's ids (sex, skin,
head, shirt and pack).
