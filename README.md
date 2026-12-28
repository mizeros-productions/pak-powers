<p align="center">
  <img src="itch/cover-1260x1000.png" alt="Pak Powers: Pak fires his laser at six costumed ghosts" width="560">
</p>

<h1 align="center">Pak Powers</h1>

<p align="center">A maze chase with superpowers: zap, dodge and freeze the ghosts!</p>

<p align="center"><a href="https://mizeros-productions.itch.io/pak-powers"><strong>▶ Play it online on itch.io</strong></a></p>

The ghosts want revenge, but you have superpowers. Clear ten neon mazes, grab a power-up and turn the chase around. It runs in the browser, on computers, tablets and phones.

## Powers

Only one power at a time: picking up a new one replaces the current one.

| Power | What it does |
|---|---|
| **Laser** | Zap a ghost from across the corridor |
| **Invisibility** | Slip right through the ghosts |
| **Freeze** | Chain them up, then eat them for 200, 400, 800 and 1,600 points |

From level 6, the mazes double in size and six **super ghosts** suit up. The first hit knocks the suit off, the second one finishes the job.

| | |
|---|---|
| ![Pak fires the laser in level 1](itch/screenshot-1-laser.png) | ![Four ghosts in chains in level 3](itch/screenshot-2-freeze.png) |
| ![The six super ghosts in their suits](itch/screenshot-3-super-ghosts.png) | ![A ghost loses its suit in level 8](itch/screenshot-4-suit-off.png) |

## Controls

| | Computer | Phone or tablet |
|---|---|---|
| Move | Arrows or WASD | Swipe |
| Fire the laser | Space | FIRE button |
| Pause | P or Esc | PAUSE button |
| Mute | M | SOUND button |

You have 3 lives, plus an extra one at 10,000 points. Lose them all and it is back to level 1.

## Run it yourself

You need [Node.js](https://nodejs.org) 22.18 or newer.

```sh
npm install
npm run dev      # play locally, with live reload
npm test         # check the game rules
npm run build    # build the static site into dist/
```

While developing, add `?level=6` to the address to start at a given level, or `?level=5&cutscene` and `?level=10&cutscene` to watch the two cutscenes.

## How it works

Built with [three.js](https://threejs.org), TypeScript and Vite. There are no image or sound files for the game itself: characters and mazes are modelled in code, and the music and effects are synthesised live with the Web Audio API.

| Path | Contents |
|---|---|
| `src/game/` | Rules, levels and ghost behaviour, with no rendering, so they can be tested on their own |
| `src/render/` | Mazes, characters, effects and cutscenes |
| `src/music.ts`, `src/audio.ts` | Scores, instruments and sound effects |
| `src/main.ts` | Screens, controls and the main loop |
| `tests/` | Tests of the rules and levels |
| `itch/` | Package, images and listing for itch.io |

## Credits

Made with the help of generative AI (Claude, by Anthropic): code, characters, mazes, music and texts.

The licences of three.js and of the Bungee and Chakra Petch fonts are in [public/licenses.txt](public/licenses.txt).

An original game, not affiliated with or endorsed by any other game or company.
