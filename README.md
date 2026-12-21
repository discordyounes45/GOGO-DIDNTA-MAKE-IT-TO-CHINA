# GOGO — first-person horror game

Plain HTML + CSS + JS (three.js is loaded from a CDN). No build step.

## Files
- `index.html`, `style.css`, `game.js`
- `assets/model.fbx` — Gogo

## Host on GitHub Pages
1. Create a new GitHub repository and upload **all** of these files, keeping the `assets` folder.
2. Repo → **Settings → Pages** → Source: *Deploy from a branch* → branch `main`, folder `/ (root)` → Save.
3. After a minute your game is live at `https://YOUR-USERNAME.github.io/REPO-NAME/`.

## Test locally
Opening `index.html` by double-click will NOT work (browsers block modules and model loading from `file://`). Run:

    python3 -m http.server 8000

then open http://localhost:8000

## Controls
WASD move · Mouse look · Shift sprint · C crouch · F flashlight · E interact / hide in wardrobes & locker
J (hold) mission log · H hint · G waypoint on/off

## Tweaking
Everything is at the top of `game.js` (`CFG`): speeds, batteries, Gogo's size and chase speed.
If Gogo walks sideways or backwards, change `GOGO_YAW_OFFSET` to `Math.PI` or `Math.PI / 2`.

## Gameplay
1. Find the **crowbar** upstairs (spawned randomly in one of several rooms).
2. Descend the **kitchen stairs** (marked `BASEMENT`) into the new concrete underground area.
3. Pry open the boarded **locked cabinet** in the basement storage room to get the **fuse** (loud!).
4. Insert the **fuse** into the **fuse box** beside the cellar vault to power the keypad lock.
5. Find the randomized **4-digit code** (`I`–`IV`) painted on the basement and upstairs walls.
6. Enter the code on the **vault keypad** to unlock the **final key**.
7. Go back up the stairs, restart the **generator** in the north-east room (hold `E`, loud!), and escape through the **front door**.

The flashlight has a battery; pick up batteries upstairs and in the basement.

## Changes in this version
- Added a full underground **basement** with a walkable wooden **staircase** descending from the kitchen (with guard railings, vertical shaft walls, red `BASEMENT` sign, and a way back up), storage room, boiler corridor with overhead pipes, cellar vault room, flickering utility bulbs, and a basement metal hiding locker.
- Added multi-level pathfinding & line-of-sight so Gogo can follow you down and back up the stairs.
- Replaced the 5 loose keys with the **multi-step puzzle chain**: Crowbar → Locked Cabinet → Fuse → Powered Fuse Box & Vault Keypad → Randomized 4-digit Wall Code (`I`–`IV`) → Final Key.
- Updated HUD with inventory readout, discovered wall-code tracker, dynamic objective line, and an interactive vault keypad overlay (mouse or keyboard).

## Mission system (new)
- 10 ordered missions: crowbar → basement → cabinet → fuse → power → 4 wall marks → vault → final key → generator → escape.
- HUD shows the current objective, its description and a progress bar (wall marks, generator).
- A gold **waypoint** marks the target with distance; on the wrong floor it points to the stairs. Toggle with `G`.
- Finishing a mission shows a **MISSION COMPLETE** toast and chime. Hold `J` for the full mission log.
- If you stall on a step for `CFG.HINT_AFTER` seconds (70 s) a hint appears; press `H` for one any time.
  The crowbar hint names its room; the wall-mark hint lists which marks are still missing and where.
- The escape screen shows your time.
- Fixes: wall marks could be read through walls or while hiding; the generator had no interact prompt;
  the mouse could stay unlocked after closing the keypad (now falls back to the pause screen).

## Gogo's crying
The monster cry is `assets/gogo-cry.mp3`. It plays on the menu and comes from Gogo's position in game. If the file is missing, `cry.js` synthesises a voice instead.

## Hiding voice
`assets/hide.wav` plays once each time you hide, and stops if you come out early.

## Intro voice
`assets/intro.wav` ("Gogo wanted to go to China, you didn't help him, and now he's chasing you!") plays once at the start of every new run, half a second after you press ENTER THE HOUSE. It does not replay when resuming from pause, and stops if you die first.

## Days (lives)
You have `CFG.DAYS` (3) days. Each time Gogo catches you costs one day: the next day starts with you and Gogo back at the start, but your puzzle progress, items and battery are kept. If he catches you on the last day the whole game restarts from scratch. The current day shows in the top-left HUD.
