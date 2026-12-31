# Hochdecker

A small RC model flying simulator in the browser. Plain HTML, ES modules and Three.js; no build step.

Fly 22 RC models at the grass airfield, aboard a moving aircraft carrier, at Kennedy Space Center or in an Alpine valley with lakes, forests and ridge lift. Choose the location in the Fly menu. The browser remembers your selection.

- **Sport** — Trainer, bush plane, Beaver floatplane, winch-launched glider, biplane, aerobat, turbine jet, helicopter and quadcopter.
- **Military** — P-51 Mustang, Fieseler Storch, F-16, UH-1 Huey, F-14 Tomcat, A-10 Thunderbolt II and AV-8B Harrier.
- **NASA** — Space Shuttle Enterprise, Boeing 747 Shuttle Carrier Aircraft and Saturn V.
- **Private** — Learjet 35, Gulfstream G650 and Pilatus PC-12.

## Special controls

- **Aircraft Carrier** — Use full throttle to engage the catapult on powered planes. Land along the centreline from the stern and touch down before the four arresting wires. The pilot moves with the deck, so even calm weather gives a headwind.
- **Beaver** — An amphibious floatplane. In the Alpine Valley it starts on the lake and you stand on the shore; elsewhere it uses its wheels, which fold into the floats over water. Steer with the rudder, let it rise onto the step, then pull up gently. It can also land on the sea beside the carrier.
- **Harrier** — Press F before takeoff to point the nozzles down. Hold W to climb, release to hover and hold S to descend. Above 10 m, press F again and add power for forward flight.
- **Tomcat** — Wing sweep follows airspeed automatically.
- **Enterprise** — Start on final approach. The landing gear lowers automatically and the drag chute opens on touchdown.
- **747** — Fly level above 15 m at 47 km/h or more and press F to release Enterprise. You fly the shuttle from there. R resets the pair.
- **Saturn V** — Hold W to ignite, steer during powered ascent and watch the stages separate. This is a model rocket with a ballistic coast after burnout. R returns it to the pad.

F also maps to the top face button on a standard gamepad or the labelled action button on touchscreens.

**Play:** https://sk4ndal-commits.github.io/hochdecker/

![A Storch over the airfield](thumb.png)

## Older computers
Under Settings, set Graphics to Low. This removes the grass blades and half the trees, replaces the real shadow with a simple one and lets the resolution drop further when frames are slow. "Frame rate" shows how fast the game runs; "Minimal display" hides everything but the main instruments.

## Run locally
    python3 -m http.server 8000

Then open http://localhost:8000. Controls are listed in the menu. Gamepads and USB transmitters work; set up the sticks under Settings.

## Desktop app
    npm install
    npm run desktop      # try it in a window
    npm run dist:mac     # Mac apps for Apple Silicon (arm64) and Intel (x64)
    npm run dist:linux   # .deb and AppImage

The files land in `dist/`. F11 switches to full screen, on a Mac use the green button. Building the Mac app on Linux needs [rcodesign](https://github.com/indygreg/apple-platform-rs/releases) on the PATH; on a Mac nothing extra.

**Install on a Mac** (macOS 13 or newer): unzip, drag Hochdecker into Applications and open it. The app is not notarized by Apple, so a downloaded copy is blocked the first time: open System Settings → Privacy & Security and choose Open Anyway.

## Where things are
- `electron/main.js` desktop window, `electron/sign-mac.mjs` signature for Mac apps built on Linux
- `js/physics.js` flight physics at 240 steps a second, without Three.js
- `js/models.js` size, weight, power and control throws of every aircraft: tune the feel here
- `js/floats.js` buoyancy, planing and water drag of the floatplane
- `js/wind.js` wind, gusts, turbulence and thermals
- `js/soaring.js` birds, winch and cable
- `js/build.js` aircraft shapes, `js/military.js` paint and markings of the military models, `js/field.js` the airfield
- `js/private.js` paint and airframes of the private aircraft
- `js/scale.js` scale aircraft and Saturn V, `js/locations.js` additional scenery, `js/deck.js` carrier deck operations
- `js/views.js` the seven cameras, `js/marker.js` the height line, `js/hud.js` instruments and map
- `js/quality.js` automatic resolution, frame rate, low graphics and thinned distant terrain
- `js/keys.js` how a key press becomes a smooth stick movement: tune the keyboard feel here
- `js/input.js` keyboard, gamepad, transmitter and touch

## Test
    npm test

Flies every model in Node: level flight, glide, stall, take-off, gusts, hover landing, wing sweep, vertical flight, staging, drag chute, deck operations and water handling.

Uses [Three.js](https://threejs.org) r128 (MIT) and the [Barlow](https://github.com/jpt/barlow) typeface (SIL Open Font License, see `vendor/fonts/OFL.txt`), both in `vendor/`, so it runs offline.
