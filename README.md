# Hochdecker

A small RC model flying simulator in the browser. Plain HTML, ES modules and Three.js; no build step.

Twelve models. Sport: a trainer, a bush plane and a glider (all Hochdecker, high-wing), a biplane, an aerobatic low-wing, a jet, a helicopter and a quadcopter. Military: a P-51 Mustang, a Fieseler Storch, an F-16 and a UH-1 Huey. Fly them from the pilot's spot beside a grass runway, with wind, gusts and thermals. The glider goes up on a winch.

**Play:** https://sk4ndal-commits.github.io/hochdecker/

![A Storch over the airfield](thumb.png)

## Run locally
    python3 -m http.server 8000

Then open http://localhost:8000. Controls are listed in the menu. Gamepads and USB transmitters work; set up the sticks under Settings.

## Where things are
- `js/physics.js` flight physics at 240 steps a second, without Three.js
- `js/models.js` size, weight, power and control throws of every aircraft: tune the feel here
- `js/wind.js` wind, gusts, turbulence and thermals
- `js/soaring.js` birds, winch and cable
- `js/build.js` aircraft shapes, `js/military.js` paint and markings of the military models, `js/field.js` the airfield
- `js/views.js` the seven cameras, `js/marker.js` the height line, `js/hud.js` instruments and map
- `js/keys.js` how a key press becomes a smooth stick movement: tune the keyboard feel here
- `js/input.js` keyboard, gamepad, transmitter and touch

## Test
    npm test

Flies every model in Node: level flight, glide, stall, take-off, gusts, hover and landing.

Uses [Three.js](https://threejs.org) r128 (MIT) and the [Barlow](https://github.com/jpt/barlow) typeface (SIL Open Font License, see `vendor/fonts/OFL.txt`), both in `vendor/`, so it runs offline.
