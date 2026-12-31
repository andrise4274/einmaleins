# Einmaleins – Reise ins All

## Play game: [https://einmaleins.pages.dev/](https://einmaleins.pages.dev/)

#### Description:
This is a browser game to learn the multiplication tables, or "Einmaleins" in German, by heart. It was created during my civil service to help classes which I was in as a support teacher learn einmaleins in a fun way. It works without backend to be able to run it for free on Cloudflare Pages.

The game is an endless climbing game: a multiplication is shown at the top of the screen and three answer platforms float above the player. The player jumps to the platform with the correct answer and climbs higher and higher – from a green meadow on earth, through the clouds and the stratosphere, past the moon and the planets, into the Milky Way and far beyond. The parallax background scrolls endlessly; every zone reached is announced with a banner.

#### Controls
- **Touch:** swipe left, up or right on the game area (left / middle / right answer). You can also tap an answer platform directly.
- **Keyboard:** arrow keys (left / up / right) or A / W / D.
- **Mouse:** click-drag in a direction works like a swipe.
- Pause with the Pause button or Escape / P.

#### Gameplay
- Each correct answer climbs one row and adds 10 m of altitude. The world constantly scrolls down, so if you answer too slowly you sink – if you fall off the bottom of the screen, the game is over.
- Consecutive correct answers build a combo ("Serie"): every 5 in a row increases the point multiplier up to x5.
- The speed slowly increases with altitude (max 2x) on top of the selected level.
- Levels: gemütlich, mittel, schwer, Endgegner (selectable on the start and pause screens).
- The high score is stored locally in the browser (localStorage) and shown on the menu, start and game-over screens.
- Wrong answers show the correct solution briefly and make that question reappear more often (adaptive practice).

#### Question logic
Questions are generated dynamically instead of being stored in a fixed table:
- The multiplication is drawn from a practice bag containing the selected table(s). Questions answered wrongly are pushed back into the bag twice, so they come up more often.
- The two wrong answers (distractors) are generated per question from plausible mistakes: off-by-one row or table (e.g. 7x7 instead of 7x8), addition instead of multiplication, +/- the table number, +/- 10, digit swaps, etc. They are different every time a question appears.
- The three answers are shuffled, so the correct answer is in a random position (left, middle or right) on every appearance.

#### Zones (altitude)
| Zone | Altitude |
|---|---|
| Grüne Wiese | 0 m |
| Wolkenmeer | 30 m |
| Stratosphäre | 80 m |
| Weltraum | 150 m |
| Mond | 250 m |
| Planeten | 400 m |
| Milchstraße | 650 m |
| Tiefes All | 1000 m, then endless sections every 500 m with shifting colors |

## Code
The project has the following files:
- `index.html` – menu page: pick a table (1er–10er or all) and see the high score
- `app.js` – menu logic, redirects to `einmaleins.html?data=<mode>`
- `einmaleins.html` – game page: canvas, HUD (question, score, altitude, zone, combo), start/pause/game-over overlays
- `einmaleins.js` – the whole game: input (swipe/keys/tap), question generator, parallax background, game loop
- `style.css` – styles for both pages
- `data.js` – the original hardcoded question table, no longer used by the game (kept for reference)
- `/pictures` – player sprite (einstein.png); all other graphics are drawn procedurally on canvas
- `/audio` – background music (switches track after 100 correct answers); sound effects are generated with WebAudio

### einmaleins.js structure
Everything runs inside `window.addEventListener('load', ...)`:
- **utils**: math and color helpers (lerp, smoothstep, color lerp, hue rotation for the endless deep-space zones)
- **audio**: WebAudio sound effects (jump, correct with rising pitch per combo, wrong, zone fanfare, game over) plus the two music tracks with a mute toggle
- **questions**: practice bag, distractor generator, shuffled answers
- **zones**: zone table, `zoneInfo(alt)` and `skyColors(alt)` for the continuously blending sky gradient
- **background**: procedurally generated sprites (clouds, sun, earth, moon, Mars, Jupiter, Saturn, Neptune, galaxy, nebulas) and parallax layers (stars in 3 depths, clouds, birds, hills, shooting stars)
- **world**: rows of three answer platforms above a home platform; the camera drifts down constantly and follows the player upwards, which creates the time pressure
- **gameplay**: `chooseLane(lane)` starts a jump; correct jumps land on the platform and become the new home, wrong jumps bounce back and reveal the correct answer
- **draw**: sky gradient, parallax layers, platforms styled per zone (cloud, rock, crystal, nebula), player with jetpack flame, particles and floating texts
- **debug**: append `&debug=1` to the URL to expose `window.__game` with state getters and functions for automated testing

### URL parameters
- `?data=1` … `?data=10` – practise a single table
- `?data=0` (or any other value) – mix all tables from 1x1 to 10x10
- `&debug=1` – expose the debug handle `window.__game`
