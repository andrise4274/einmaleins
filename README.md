# Einmaleins – Reise ins All

## Play game: [https://einmaleins.pages.dev/](https://einmaleins.pages.dev/)

#### Description:
This is a browser game to learn the multiplication tables, or "Einmaleins" in German, by heart. It was created during my civil service to help classes which I was in as a support teacher learn einmaleins in a fun way. It works without backend to be able to run it for free on Cloudflare Pages.

The game is an endless climbing game: a multiplication is shown at the top of the screen and three answer platforms float one tile up-left, straight up and up-right from the player. The player jumps to the platform with the correct answer and climbs higher and higher – through the real atmospheric layers with realistic altitude readouts, past the moon and the planets at their real distances, into the Milky Way (measured in light-years) and endlessly beyond. The parallax background scrolls endlessly; every zone reached is announced with a banner.

#### Controls
- **Touch:** swipe left, up or right on the game area (jump to the left / middle / right answer). You can also tap an answer platform directly.
- **Keyboard:** arrow keys (left / up / right) or A / W / D.
- **Mouse:** click-drag in a direction works like a swipe.
- Pause with the Pause button or Escape / P.

#### Jump & camera model
- The world is organized in columns ("tiles"). The three answers of the next row always sit exactly one tile up-left, straight up and one tile up-right from the player.
- After every jump the camera pans (0.22 s) until the player is exactly centered horizontally again. The rows above are re-based in sync with the camera target, so they stay visually fixed while the player slides back to the middle and the old platform trails away.
- Input is ignored while the re-centering pan runs, so rapid double jumps can never glitch.
- Dim scenery tiles are rendered up to 5 columns beyond both screen edges, and old platforms remain as a fading trail, so the world never shows void when the camera pans.

#### Gameplay
- Each correct answer climbs one row. The world constantly scrolls down, so if you answer too slowly you sink – if you fall off the bottom of the screen, the game is over.
- Consecutive correct answers build a combo ("Serie"), rewarded twice:
  - **Points:** every 5 in a row increases the point multiplier up to x5 (10, 20, 30, 40, 50 points per answer).
  - **Climb speed:** `streakProgress(combo)` = 1x up to combo 9, 1.5x from combo 10, 2x from combo 20, capped at 2.5x from combo 30 – so a good streak makes the zones pass up to 2.5x faster (a "Höhe x1,5!" popup announces each step).
- The speed slowly increases with progress (max 2x) on top of the selected level.
- Levels: gemütlich, mittel, schwer, Endgegner (selectable on the start and pause screens).
- The high score is stored locally in the browser (localStorage) and shown on the menu, start and game-over screens.
- Wrong answers show the correct solution briefly and make that question reappear slightly more often: its weight in the question pool rises from 1 to 1.5 (about 1.7x as frequent), and returns to normal as soon as it is answered correctly once (adaptive practice without drilling).

#### Altitude readout (realistic)
The HUD altitude is decoupled from the game grid: each zone maps its jump range onto a realistic altitude range (logarithmic interpolation for very wide ranges), and the counter animates smoothly between jumps so the metres visibly fly by. Units are chosen automatically with German formatting: `m`, `km`, `Mio. km`, `Mrd. km`, `Lichtjahre`.

#### Zones (jump spans are about double the previous version)
| Zone | Jumps | Realistic altitude |
|---|---|---|
| Troposphäre | 16 | 0 – 12 km (hills, trees, sun, clouds, birds) |
| Stratosphäre | 14 | 12 – 50 km (deep blue, first stars) |
| Mesosphäre | 20 | 50 – 85 km (frequent meteors, glowing meteor platforms with hot cracks) |
| Ionosphäre | 30 | 85 – 600 km (aurora, ISS at 400 km) |
| Exosphäre | 50 | 600 – 10.000 km (Earth globe below, satellites) |
| Weltraum | 40 | 10.000 – 300.000 km |
| Mond | 70 | 300.000 – 470.000 km (moon flyby at 384.400 km) |
| Planeten | 60 | 470.000 km – 2 Mrd. km (Venus 40 Mio. km, Mars 75 Mio. km, Jupiter 630 Mio. km, Saturn 1,35 Mrd. km) |
| Milchstraße | 80 | 4,2 – 26.000 Lichtjahre (galaxy, nebulas) |
| Tiefes All | 100 per cycle | endless cycles with shifting colors, counted in light-years |

## Code
The project has the following files:
- `index.html` – menu page: pick a table (1er–10er or all) and see the high score
- `app.js` – menu logic, redirects to `einmaleins.html?data=<mode>`
- `einmaleins.html` – game page: canvas, HUD (question, score, altitude, zone, combo), start/pause/game-over overlays
- `einmaleins.js` – the whole game: input (swipe/keys/tap), weighted question pool, tile/camera model, parallax background, game loop
- `style.css` – styles for both pages
- `data.js` – the original hardcoded question table, no longer used by the game (kept for reference)
- `/pictures` – player sprite (einstein.png); all other graphics are drawn procedurally on canvas
- `/audio` – background music (two tracks that alternate endlessly when one ends, plus an early switch to track 2 after 100 jumps); sound effects are generated with WebAudio

### einmaleins.js structure
Everything runs inside `window.addEventListener('load', ...)`:
- **utils**: math, color helpers and German altitude formatting (`formatAlt`, `deNum`)
- **audio**: WebAudio sound effects plus the two music tracks with a mute toggle; the tracks alternate endlessly via their `ended` events (no `loop` attribute)
- **questions**: weighted question pool (`questions[]` with per-question `weight`, `pickQuestion()` weighted walk, `punish(key)` raises a wrong answer's weight to 1.5, `reward(key)` resets it to 1 on the next correct answer), distractor generator, shuffled answers
- **zones**: zone table measured in jumps, `zoneInfoAt(j)`, `displayAltAt(j)` (realistic altitude), `jumpsForDisplayAlt(alt)` (inverse, used to place the moon/planets/ISS at their real distances), `skyColors(j)`
- **layout**: tile width `TW`, `columnX(c)`; layout metrics are locked per session so small mobile resizes (URL bar) never shift the world
- **background**: procedurally generated sprites (clouds, sun, earth, moon, Venus, Mars, Jupiter, Saturn, Neptune, ISS, satellite, galaxy, nebulas), pre-rendered star layers (blitted per frame instead of hundreds of arc calls), pre-rendered platform bodies (no per-frame shadowBlur), aurora bands, parallax layers
- **world**: rows of three answer platforms at columns `baseCol-1..baseCol+1`, a home platform, a fading trail of old platforms and dim deco tiles up to 5 columns beyond the screen edges
- **camera**: vertical drift + follow as before; horizontal `camX` (animated) vs `camTargetX` (discrete) – rows render relative to `camTargetX` and are re-based on every landing, so they stay visually fixed while the player (rendered relative to `camX`) pans back to the centre
- **gameplay**: `chooseLane(lane)` starts a jump to column `baseCol-1+lane`; correct jumps land, re-base the rows and start the re-centering pan; wrong jumps bounce back and reveal the correct answer
- **mobile**: synthetic-mouse-after-touch guard (no double jumps), resize threshold (small resizes only resize the canvas buffer, full rebuilds only on orientation changes), particle cap, pixel-ratio cap, no backdrop-filter over the animating canvas
- **performance**: the render loop freezes completely behind the pause/game-over overlays (zero redraws, one redraw on resize) and runs at 30 fps on the start screen; player glow/flame are pre-rendered sprites and the danger vignette gradient is cached, so no gradients are created per frame; full-screen overlays use a mostly opaque background instead of `backdrop-filter: blur()`; **adaptive quality** measures the real frame rate while playing and steps down (never back up within a session) when it stays below 45 fps: level 1 lowers the pixel-ratio cap to 1.25, disables aurora and twinkle stars and halves the particle cap, level 2 lowers the cap to 1.0 and also disables nebulas and shooting stars
- **debug**: append `&debug=1` to the URL to expose `window.__game` with state getters and functions for automated testing (incl. `getQuality`/`setQuality`/`getDrawCount`)

### URL parameters
- `?data=1` … `?data=10` – practise a single table
- `?data=0` (or any other value) – mix all tables from 1x1 to 10x10
- `&debug=1` – expose the debug handle `window.__game`
