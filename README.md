# Star Playground

A cel-shaded 3D star system sandbox for kids (about 7 and up). Drag stars, planets, black holes and explosions into space and watch real gravity do the rest.

## Play

In a browser: https://danwij.github.io/starsystem/ (on a computer, tablet or phone)

### On your computer

| Computer | Download |
| --- | --- |
| Windows 10 or newer | [Installer](https://github.com/danwij/starsystem/releases/latest/download/StarPlayground-Setup.exe), or a [.zip](https://github.com/danwij/starsystem/releases/latest/download/StarPlayground-win-x64.zip) to play without installing |
| Mac, macOS 13 (Ventura) or newer | [.dmg](https://github.com/danwij/starsystem/releases/latest/download/StarPlayground-mac.dmg) |
| Linux that still gets updates | [AppImage](https://github.com/danwij/starsystem/releases/latest/download/StarPlayground-linux-x86_64.AppImage), or a [.tar.gz](https://github.com/danwij/starsystem/releases/latest/download/StarPlayground-linux-x64.tar.gz) |

The game is not code-signed, so Windows shows a SmartScreen warning the first time: choose *More info*, then *Run anyway*. A Mac blocks the game the first time: go to *System Settings*, *Privacy & Security* and choose *Open Anyway*.

When it starts, the game asks GitHub whether there is a newer version. The Windows installer version and the Linux AppImage then download it by themselves and install it when you quit (or click the link on the start screen to do it now). On a Mac, and for the `.zip` and `.tar.gz`, the start screen shows a link: install it over the old one. The start screen also shows the version number and a *Check for updates* button; in a browser it shows when the game was last updated.

### How to play

- **Our Solar System**, **Surprise Me!** (random system) or **Empty Space**
- Drag a picture into space, or tap it and then tap in space
- **Shoot!** tab: pick anything from a grain of sand to a second Sun, set how fast it goes (up to 99.99999% of light speed), press where it starts and drag to aim. Time waits while you aim, and the arrow turns green over something you can hit. Let go on something to hit it: the game works out where it will be and how gravity bends the way there. Press on a planet to shoot from there
- **Mega** tab: things nobody has built yet. Drop a Dyson Sphere, a Ringworld or a Star Engine on a star to build it around that one (anywhere else, the nearest star gets it, or a new one). Worlds behind it get no light and freeze, small rocks break on it, and a world that flies into it tears it apart. A Space City circles whatever is near. *Take it apart* on the card of the star undoes it; it also falls to pieces when its star grows older or explodes
- Crashes go much like real ones: most worlds melt together, only a very fast hit breaks them, and a fast hit on the side lets both go on. Small rocks always break
- Time slider: from real time to 1 month per second. Slow time down to follow something at almost light speed
- Tap something to visit it and read (or hear) about it; drag it to move it
- Tap the name on its card to give it a name of your own. It keeps that name when it grows older or changes, and in saved games
- Drag empty space to look around, drag with the right mouse button to move around, scroll or use + / − to zoom. On a touch screen: slide two fingers to move around, pinch to zoom
- Settings (the gear): fun or realistic scale for new games (see below), cartoon or realistic style (picture and buttons), music on or off, window or full screen, resolution (Auto: full screen, as sharp as the computer can manage), frame rate limit
- The sticker book lists 37 things to make happen, with hints

## Build

`npm install`, then `npm start` runs the game.

| Command | Makes (in `dist/`) |
| --- | --- |
| `npm run build:win` | Windows installer, and a `.zip` that runs without installing |
| `npm run build:linux` | Linux `.AppImage` and `.tar.gz`. Run it on Linux |
| `npm run build:mac` | Mac `.dmg` for Intel and Apple Silicon. Run it on a Mac |

Every push to `master` that changes the game also builds all of these on GitHub and publishes them as a [release](https://github.com/danwij/starsystem/releases) with the next version number (`.github/workflows/release.yml`).

On Windows with Docker Desktop, this makes the Linux files too (PowerShell):

```
docker run --rm -v "${PWD}:/p" node:24-slim sh -c "mkdir /w && cd /p && cp -r package.json package-lock.json main.js src build /w && cd /w && npm ci && npm run build:linux && mkdir -p /p/dist && cp dist/*.AppImage dist/*.tar.gz /p/dist"
```

`npm test` checks the physics and that every phenomenon can be triggered.

## What is real and what is squeezed

Real: Newtonian gravity between all bodies, Kepler orbits, heat falling with distance squared, planet temperatures (starlight, colour, air and heat from inside, in balance with what they radiate away), the comfy (habitable) zone, star colours and life cycles, tidal break-up, light bending around black holes, the inspiral of merging dead stars, tail directions of comets, eclipse shadows, the order of planet sizes and distances, tilts and backwards moons. Shots too: their speed on the Earth-to-Sun scale (light takes 8 minutes), their energy by Einstein's formula, and whether that is enough to break a world apart for good (`src/real.js`).

Squeezed so it fits a screen and a child's patience (the *Fun* scale, see below for the *Realistic* one):

- Sizes, distances and times are compressed. Planets are far too big for their orbits.
- Planets pull harder than they should, so moons can orbit on screen; in return their pull stops at a set reach (`src/physics.js`).
- Explosions and glowing craters keep their own pace when time is slowed down, or they would last for days.
- Temperatures use the real distance that belongs to a squeezed one (`realLight` in `src/real.js`), and worlds warm up or cool down in about a minute instead of thousands of years or more.
- Star ages, mass theft and inspirals take seconds instead of millions of years.
- Wormholes are pure theory, and the game says so.
- A Dyson Sphere fits closely around its star, so all planets are outside it, and a Ringworld is much wider than in the stories. A Star Engine moves its star in minutes instead of millions of years.

With the *Realistic* scale (Settings, for new games; a saved game keeps its own) sizes, distances, masses and the brightness of stars are the real ones, for our solar system and for everything you put down. From afar every world is drawn as a dot; visit one to see it. What stays squeezed there:

- Clouds, galaxies and wormholes: real clouds are light years wide.
- Time, as above: explosions, warming up, star ages, mass theft and inspirals.
- Dots, explosions and tails are drawn big enough to see.
- Loose rocks nearly always fly past worlds, as in real life, and moons do not pull on anything.

## Code

`catalog.js` things and facts · `physics.js` gravity and orbits · `real.js` real speeds, masses and energies · `world.js` rules and events · `systems.js` solar system and random generator · `shaders.js` cartoon and realistic shading · `view.js` drawing · `app.js` buttons · `settings.js` choices · `sound.js` sounds · `music.js` the background tune
