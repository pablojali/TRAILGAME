# Race seen from behind: demo (24 November 2026)

A prototype of the race screen seen from behind the runner, from the owner's brief: the trail runs
to the horizon, trees and rocks grow and slide to the sides as they come near, the mountains stay
almost still, and rivals can be added and removed at any time. It is a separate screen and does not
touch the game's races.

## How to run it

- In the game: open **`/race-demo`** (for example `http://localhost:5173/race-demo` with
  `npm run dev`, or the same path on a preview deploy).
- On a phone on the same network: `npm run dev:lan`, then open the address it prints, followed by
  `/race-demo`.

**Debug panel (top left):**
- **Speed:** the player's speed in m/s; 0 stops the runner.
- **Forest density:** more or fewer pines, bushes and grass, down to none (100% as designed).
- **Ground:** the meadow and trail textures, the **photo trail from above** (one photo for the
  trail and its sides), or the **photo trail at eye level** (one picture that loops); switching to
  either photo keeps five rivals.
- **Run to the aid station (6 s):** plays a segment (see below); **Leave the aid station** runs on.
- **Picture loops every … m:** with the eye-level picture, how many metres run before it starts again.
- **Runner size:** how much of the screen's height the player takes (50% by default, the owner's
  choice of 28 November 2026; it was 60%), from the top of the head to the
  bottom edge, which cuts the legs at mid-thigh (owner, 24 November 2026: like the reference GIF, but
  smaller). The camera moves to match.
- **Rivals:** the demo starts with eight, one for each sex and skin tone, or more when a sex has
  more than four shirts or pairs of shoes, so every kit is on someone (`startingCast`).
- **Rival + Gap:** holds the selected rival at a gap. Negative means ahead, positive means behind.
  **Let it run** releases it.
- **fps:** frames per second, measured by the view.
- **Hide:** folds the panel away.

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
  aid station shows ahead. Trees, bushes and rocks are kept 3 m before and 7 m after it.
- **Art:** coded drawings until the owner's cut-outs exist (transparent, golden-hour light):
  `scene/aid-tent` (tent with its table, from the front or slightly from the side; 2.5 m tall,
  standing on the right of the trail), `scene/volunteer-1` (1.7 m), `scene/aid-flags` (the sign or
  flags on the left, 2.2 m). Each is cut to its drawing like the decor, so margins do not matter.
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

## A clip as the background (`videoBackdrop.ts`)

The panel no longer offers it (owner, 1 December 2026: the picture that loops replaces it, and
adding or removing rivals went with it); the engine keeps it (`RaceView`'s `video`).

With a clip, the engine draws it over the whole screen (covering it without stretching) in place of
the sky, hills, ground, trail and scenery; the runners and the aid station are drawn on top as
usual, and the trail runs straight (a clip's bends are its own). The clip loops and follows the
runner's speed: it plays as filmed at 3.2 m/s (`CLIP_SPEED`), faster or slower between 0.25× and
2.5×, and stops at a standstill (at the aid station). For the runners to sit right on it, a clip
should be filmed from behind a runner at head height (about 1.7 m), looking along a straight or
gently bending trail, at a steady jogging pace, with nobody on the trail, 6–10 seconds long and
starting and ending alike so it loops, 16:9, mp4 (H.264) or webm.

## How it is built

Everything is in `src/features/race-demo/`. It uses plain 2D canvas, with no new library.

| File | What it does |
|---|---|
| `types.ts` | The state the view draws: `{ speed, runners: [{ id, gapMetros, appearance }], player: { appearance } }`. |
| `projection.ts` | The pseudo-3D camera. scale = FOCAL / z; a rival's z = player's z − gap; things fade in from the horizon and out near the lens; the trail's slow bends. The camera's height and the player's depth follow from the framing (where the head sits and where the bottom edge cuts the legs). |
| `world.ts` | The scenery as a fixed pool (pines, bushes, rocks, grass, pebbles). Pieces that pass the camera go back to the horizon; none are created or destroyed per frame. Rivals ease their gap and fade in and out. |
| `runnerRig.ts` | **Animation only:** a pose from a stride phase that follows the speed: which drawn frame to show (one per quarter stride), the bounce and the hip sway. |
| `backSprites.ts` | The runner's art: finds each layer's pictures per frame (mirroring frames 1 and 2 for 3 and 4), and puts each look together once per size, so a runner costs one picture per frame. |
| `drawRunner.ts` | **Drawing only:** draws a runner from behind from a pose: the art's frame moved by the bounce and sway, or coded shapes while there is no body art. |
| `raceView.ts` | The engine: the frame loop and the layers. Sky and mountains, then the far forest, then the ground and trail, then scenery, rivals and player sorted by depth, then the light. |
| `RaceView.tsx` | The React component. It reads its state from a `source()` function once per frame, so React does not render each frame. |
| `simulation.ts` | The made-up race for the demo. The real race simulation replaces it by giving `RaceView` the same state. |
| `RaceDemoScreen.tsx` | The `/race-demo` screen and its debug panel. |

**Performance:**
- The scenery is about 100 pieces from one pool, and the sort reuses one list.
- The sky, mountains and far forest are drawn once per screen size.
- The canvas is drawn at no more than 1.5× pixel density (`maxPixelRatio`).
- Results:
  - **Desktop browser:** 60 fps with 10 rivals.
  - **Headless test browser** (no GPU, CPU slowed 4×): 17–25 fps. The canvas calls themselves take
    about 0.3 ms per frame; the time goes into painting the pixels in software.
  - **Real phone:** not tested yet, mid-range Android included. Open `/race-demo` and watch the fps
    counter.

## Where the final art goes

Drop files into **`assets/race/back-view/`**, as `.webp` or `.png`, with the names below. A file
that exists replaces its placeholder with no code change. One that does not exist keeps the coded
drawing.

### Scene

**`decor/<kind>-<n>`:** scenery pieces on a transparent background, uploaded in Trail Studio ›
Races › Motor.
- `<kind>` is `pine`, `rock`, `bush` or `grass`.
- `<n>` is the variant: 0, 1 or 2. A kind with fewer drawn variants than 3 reuses the ones drawn,
  so one pine fills the whole forest; a kind with none keeps its coded drawing.
- The engine cuts each picture to its opaque part, so empty margins in the file do not matter: the
  bottom of the drawing stands on the ground, at its horizontal centre. It keeps the picture at most
  640 px tall, so large files cost no more to draw.
- Height comes from the pool's sizes (pines 5–13 m, bushes 0.4–1 m, rocks 0.25–1.1 m); width comes
  from the picture's proportions.
- Owner, 30 November 2026: a forest. 110 pines (trees of every kind uploaded), 50 bushes and 50
  grass tufts, all drawings of a kind used however many there are (`variant` is any number, taken
  modulo the drawings); pines at least 3.5 m from the trail's centre and fading out before the lens
  (from 4.5 m), bushes 1.9 m and rocks 1.8 m away, so none overlaps the trail or its runners; 8
  pebbles on the trail. The demo's **Forest density** slider scales the pines, bushes and grass (25%
  to 200%) to weigh the forest against frames per second. A decor picture with no transparency (a
  photo, not a cut-out) is skipped for the next drawing of its kind. A clump of soil and roots drawn
  at a tree's foot is cut off (`groundLine`: below the trunk's narrowest row in the bottom fifth, when
  what is below spreads to more than 1.6 times as wide), and three tufts of the owner's grass are
  drawn across each tree's foot nearer than 25 m, so trees grow out of the ground instead of standing
  on it. Each picture is kept at most 512 px tall and halved down to 24 px; the
  halving just taller than the item on screen is drawn, so far pieces are smooth instead of grainy.
- Pebbles on the trail stay coded.
- In the game (28 November 2026): `pine-0`, `bush-0` and `rock-0`, the owner's golden-hour
  cut-outs.

**`ground/meadow` and `ground/trail`:** ground textures photographed from above, with no
transparency (owner, 28 November 2026). The engine lays them on the ground in perspective, one
screen row (or, near the camera, a strip of rows) at a time: the meadow over the whole ground, the
trail over the trail, the texture's centre on the trail's centre. They slide with the distance run,
so the ground runs at the camera, and fade into the meadow's average colour toward the horizon,
where a photo would only flicker. The trail is 1.7 m wide. The engine shrinks each photo to at most 1024 px wide; a texture that tiles
seamlessly hides the joins, and the engine lays each photo four times, mirrored across and along, so even a
photo that does not tile repeats with no seam (one width of the mirrored tile: 6 m of meadow,
4.8 m of trail). For speed (owner, 28 November 2026: the textured ground took the demo to 48 fps)
the ground is drawn at half the screen's resolution and stretched, and each texture keeps halved
copies (mipmaps) for the far rows, so the distance is a smooth blend instead of flickering pixels.
A lighter file only helps loading; the drawing cost is the same once it is shrunk. The owner's first two were uploaded as `decor/grass-0` (meadow) and
`decor/grass-1` (dirt) and moved here by Claude.

**`ground/photo-trail`:** an experiment (owner, 30 November 2026): a photo of a narrow, stony
trail seen from straight above (1024 × 1024, the trail running up its middle), saved as a webp. It
is the whole ground, trail and sides, in place of the meadow and trail textures (owner: one
picture, not a trail and a meadow); the engine gives it its depth, like any ground texture. It
spans 14 m across (the trail about 1.2 m of it), repeats ahead mirrored only along the trail, and
side by side beyond 7 m each way. On it the runners keep 35% of their usual distance from the
trail's middle. Photos taken at eye level do not work: their own perspective would have to be
undone first, and the ground next to the camera is missing from them.

**`ground/eye-trail`:** the eye-level trail (owner, 30 November 2026: simpler for the engine and
for the art, the trail designed whole in one picture): a picture of a straight trail seen from a
runner's eyes, its sides and its grass and rocks its own. The engine adds only the sky, the hills, a
few trees (at least 5 m from the trail, gone 9 m from the camera) and the runners, and the trail
runs straight (no bends). The picture's vanishing point goes on the horizon, in the middle; it is
sized to cover the screen (only scaled, never stretched).
To run, it grows from its vanishing point, as the ground does when one walks toward it: over 5 m
run (owner: several metres; the panel's "Picture loops every" changes it) it grows 1.5 times, which
moves the ground 15 m ahead exactly as far as the runner ran, and then starts again, the next start
fading in over the last 30% of each cycle. The longer the cycle, the farther the matched ground.
Faster running loops faster; standing still, it stops. The ground near the camera moves a little
slower than it should, the far ground a little faster: it is not real motion, only its feel.
For a new picture: a straight trail to a vanishing point in the middle of the picture's width and
at (or just above) its top edge, ground only (the engine draws the sky), any size; its vanishing
point and camera are in `eyeTrail.ts` (`EYE_VANISH`, `EYE_CAMERA`). The current one is the owner's
picture of 30 November 2026, 1376 × 768, horizon and vanishing point at (690, 12). (Replaced by the layers below.) It is drawn
whole, only scaled (never stretched one way more than the other); on a screen narrower than the
picture its sides are cut. The next start, fading in, has its edges faded, so they never show as
lines.

**The whole view in one picture** (owner, 1 December 2026): a picture with its own sky and far hills
above its horizon works the same way. When its horizon (`EYE_VANISH.y`) is lower than 5% of its
height, the engine draws no sky, hills or far forest of its own, sizes the picture to cover the
screen above the horizon too, and the whole picture grows and starts again; the engine adds only the
trees (the forest density, down to none) and the runners.

**The eye-level view in layers** (owner, 1 December 2026), all three the same size (1080 × 1920,
9:16), laid one over the other with the trail's vanishing point (580, 830) on the horizon:
`scene/eye-back` (sky and far hills, still), `scene/eye-treeline` (the forest at the horizon,
cut out; it comes nearer at 8% of the trail's pace (owner: a quarter was dizzying) and eases back while the trail's next start
fades in, so it never jumps) and `ground/eye-trail` (the trail and its sides, see-through above;
it grows and starts again). With `scene/eye-back` the engine draws no sky or hills of its own. In this mode
the engine's horizon moves to the picture's (43% of the screen's height instead of 38%), so the
layers are cut as little as can be. They are only scaled, never stretched: as small as covers the
screen. Guide for new layers (1080 × 1920): horizon and vanishing point at (540, 768), 40%; sky and
hills opaque down to y = 820; trees from y = 620 (tops) to 800 (foot); the trail see-through above
about y = 700; nothing important outside x = 97 to 983 (tall phones cut the sides).

**`scene/mountains`:** the far hills, on the horizon. A picture without transparency is taken as
painted on white: the engine turns the white into sky (the mist becomes a thin veil) and cuts the
picture to the drawing. It stands on the horizon, at most three quarters of the sky's height, side
by side and mirrored every other one when it is narrower than the screen, and drifts a little on
bends. With it, the coded ridges and the coded far forest step aside; the sky stays the coded
gradient with the sun.

**`scene/sky`:** the owner's sky (30 November 2026), with no transparency: it covers the sky down
to a little below the horizon, a fifth wider than the screen so it drifts on bends, and the hills
stand on it. Without it, the coded gradient and sun.

**Shadows:** each pine, bush and rock casts a soft round shadow at its foot (a share of its width,
flattened like the ground at its depth), so it stands on the ground instead of floating.

**Not yet wired:** `scene/forest` (the hills' picture already has its forest).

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
  demo starts with the whole cast: eight rivals (more when there are more kits than four per sex), one for each sex and skin tone, close ahead in a
  staggered line, bald until the hair is ready. Each rival wears the next shirt and the next pair of
  shoes of their sex (owner, 28 November 2026), so the cast shows every kit uploaded; a new kit in
  the art folder joins the round with no code change.

**Appearance ids:** the demo's rivals still carry placeholder ids (`red`, `short-dark`…) with no
art. When this view is connected to the game, the appearance will use the avatar's ids (sex, skin,
head, shirt and pack).
