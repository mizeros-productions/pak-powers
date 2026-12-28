// Maze legend: # wall, . corridor, - ghost door, space = ghost base.
export interface Theme { neon: string; top: string; side: string; floor: string; bg: string }
export type Fruit = 'cherry' | 'strawberry' | 'orange' | 'grapes' | 'melon';
export interface Level {
  map: string[];
  theme: Theme;
  ghosts: number;
  /** Column of each ghost base door. */
  bases: number[];
  start: { c: number; r: number };
  /** Fixed power-up spots; which power sits on each is drawn at random. */
  slots: [number, number][];
  fruit: Fruit;
  fruitPoints: number;
}

const mirror = (half: string) => half + [...half.slice(0, -1)].reverse().join('');

/** Double-width maze: two mirrored panels sharing their middle wall, opened at the `crossings` rows; `tunnels` wrap around. */
const wide = (west: string[], east: string[], crossings: number[], tunnels: number[]) => west.map((half, r) => {
  const row = [...mirror(half).slice(0, -1), ...mirror(east[r])];
  if (crossings.includes(r)) row[20] = '.';
  if (tunnels.includes(r)) row[0] = row[40] = '.';
  return row.join('');
});

const LEVEL_1: Level = {
  map: [
    '###########',
    '#.........#',
    '#.###.###.#',
    '#..........',
    '#.###.#.###',
    '#.....#....',
    '#####.###.#',
    '#####.#....',
    '........##-',
    '#####.#.#  ',
    '#####.#.###',
    '#####.#....',
    '#####.#.###',
    '#.........#',
    '#.###.###.#',
    '#..........',
    '###########',
  ].map(mirror),
  theme: { neon: '#2f9dff', top: '#101a4a', side: '#2149b8', floor: '#0b0e26', bg: '#070918' },
  ghosts: 4,
  bases: [10],
  start: { c: 10, r: 11 },
  slots: [[1, 3], [19, 3], [1, 13], [19, 13]],
  fruit: 'cherry',
  fruitPoints: 100,
};

/** Two side tunnels and long vertical lanes. */
const LEVEL_2: Level = {
  map: [
    '###########',
    '#..........',
    '#.####.##.#',
    '#....#.##.#',
    '####.#.##.#',
    '.....#.....',
    '#.##.#.####',
    '#.##.......',
    '#.##.##.##-',
    '#....##.#  ',
    '####.##.###',
    '.....##....',
    '#.##.##.###',
    '#.##.......',
    '#.##.####.#',
    '#..........',
    '###########',
  ].map(mirror),
  theme: { neon: '#2fe08a', top: '#0b3330', side: '#14785a', floor: '#08191a', bg: '#050f12' },
  ghosts: 4,
  bases: [10],
  start: { c: 10, r: 11 },
  slots: [[1, 3], [19, 3], [1, 13], [19, 13]],
  fruit: 'strawberry',
  fruitPoints: 200,
};

/** Winding side corridors, with a tunnel near the top. */
const LEVEL_3: Level = {
  map: [
    '###########',
    '#...#......',
    '#.#.#.####.',
    '..#...#....',
    '#.###.#.###',
    '#.....#....',
    '#.###.###.#',
    '#.###.#....',
    '#...#...##-',
    '###.#.#.#  ',
    '#...#.#.###',
    '#.###.#....',
    '#.....#.###',
    '#.###.....#',
    '#.#...###.#',
    '#...#......',
    '###########',
  ].map(mirror),
  theme: { neon: '#ff9a3c', top: '#3f2015', side: '#a8481a', floor: '#1b100d', bg: '#100908' },
  ghosts: 4,
  bases: [10],
  start: { c: 10, r: 11 },
  slots: [[1, 1], [19, 1], [1, 15], [19, 15]],
  fruit: 'orange',
  fruitPoints: 300,
};

/** Many small blocks: plenty of turns, plenty of ambushes. */
const LEVEL_4: Level = {
  map: [
    '###########',
    '#....#.....',
    '#.##.#.###.',
    '#.##...###.',
    '#....#.....',
    '##.#.#.#.##',
    '##.#...#.##',
    '...#.#.....',
    '##.#.##.##-',
    '#....##.#  ',
    '#.##.##.###',
    '#.##.......',
    '#....#.####',
    '##.#...#...',
    '##.#.###.#.',
    '##.........',
    '###########',
  ].map(mirror),
  theme: { neon: '#a879ff', top: '#27184f', side: '#5b32b4', floor: '#130c26', bg: '#0b0717' },
  ghosts: 4,
  bases: [10],
  start: { c: 10, r: 11 },
  slots: [[1, 3], [19, 3], [2, 14], [18, 14]],
  fruit: 'grapes',
  fruitPoints: 500,
};

/** The ghosts' stronghold: long lanes with few ways out, and two tunnels. */
const LEVEL_5: Level = {
  map: [
    '###########',
    '#..........',
    '#.#######.#',
    '#.#.......#',
    '#.#.#####.#',
    '..#....#...',
    '#.####.#.##',
    '#.#........',
    '#...###.##-',
    '#.#.###.#  ',
    '#.#.###.###',
    '..#........',
    '#.#.#.###.#',
    '#...#...#.#',
    '#.#####.#.#',
    '#..........',
    '###########',
  ].map(mirror),
  theme: { neon: '#ff4d4d', top: '#3b0f1c', side: '#96202c', floor: '#190a10', bg: '#0f0609' },
  ghosts: 4,
  bases: [10],
  start: { c: 10, r: 11 },
  slots: [[3, 3], [17, 3], [5, 13], [15, 13]],
  fruit: 'melon',
  fruitPoints: 700,
};

/** Super-ghost city: the first scrolling maze. */
const LEVEL_6: Level = {
  map: wide([
    '###########',
    '#..........',
    '#.###.###.#',
    '#.#.......#',
    '#.#.###.#.#',
    '#...###.#.#',
    '#.#.###.#.#',
    '#.#...#....',
    '#.###.#.##-',
    '#.###...#  ',
    '#.###.#.###',
    '#.###.#....',
    '#.###.#.#.#',
    '#.....#.#.#',
    '#.#####.#.#',
    '#..........',
    '###########',
  ], [
    '###########',
    '#..........',
    '#.###.#.###',
    '#.....#.###',
    '#.###.#.###',
    '#.###...###',
    '#.###.#.###',
    '#.#...#....',
    '#.#.###.##-',
    '#.#.....#  ',
    '#.###.#.###',
    '#.....#....',
    '#.###.#.#.#',
    '#.....#.#.#',
    '#.#####.#.#',
    '#.........#',
    '###########',
  ], [3, 8, 13], [7]),
  theme: { neon: '#ff4a86', top: '#371048', side: '#8c1f76', floor: '#1a0a26', bg: '#0e0616' },
  ghosts: 6,
  bases: [10, 30],
  start: { c: 20, r: 13 },
  slots: [[1, 3], [5, 13], [15, 13], [19, 3], [21, 15], [25, 3], [35, 3], [39, 15]],
  fruit: 'cherry',
  fruitPoints: 1000,
};

/** Two districts joined by only two passages. */
const LEVEL_7: Level = {
  map: wide([
    '###########',
    '#.........#',
    '#.###.#.#.#',
    '#.....#.#.#',
    '###.#.#.#.#',
    '###.#...#..',
    '###.#######',
    '###........',
    '###.#.#.##-',
    '###.#.#.#  ',
    '###.#.#.###',
    '###...#....',
    '###.###.###',
    '#.........#',
    '#.###.###.#',
    '#.........#',
    '###########',
  ], [
    '###########',
    '#.........#',
    '#.#####.#.#',
    '#.....#.#.#',
    '#.###.#.#.#',
    '#.###.....#',
    '#.###.#####',
    '#.....#....',
    '#.###.#.##-',
    '#.....#.#  ',
    '#.#.###.###',
    '#.#.#......',
    '#.#.#.#####',
    '#...#...###',
    '#.#####.###',
    '#..........',
    '###########',
  ], [2, 13], [3]),
  theme: { neon: '#25dcd6', top: '#0a3040', side: '#136a80', floor: '#07171f', bg: '#040d12' },
  ghosts: 6,
  bases: [10, 30],
  start: { c: 20, r: 13 },
  slots: [[1, 1], [1, 15], [19, 1], [19, 15], [25, 1], [25, 9], [35, 1], [35, 9]],
  fruit: 'strawberry',
  fruitPoints: 1500,
};

/** Open lanes and two tunnels: ghosts come from everywhere. */
const LEVEL_8: Level = {
  map: wide([
    '###########',
    '#..........',
    '#.###.###.#',
    '#.....#...#',
    '#.###.#.###',
    '#.....#.###',
    '#.#####.###',
    '#..........',
    '#.#####.##-',
    '#.....#.#  ',
    '#.###.#.###',
    '#.....#....',
    '#.#.#######',
    '#.#.#####..',
    '#.#.#####.#',
    '#.........#',
    '###########',
  ], [
    '###########',
    '#..........',
    '#.#.#.###.#',
    '#.#.#.###.#',
    '#.#.#.###.#',
    '#.#........',
    '#.###.#.###',
    '#.....#....',
    '#.###.#.##-',
    '#.......#  ',
    '#.#####.###',
    '#.#####....',
    '#.#####.###',
    '#.....#.###',
    '#.###.#.###',
    '#..........',
    '###########',
  ], [5, 9, 13], [3, 11]),
  theme: { neon: '#c3ee3a', top: '#25320f', side: '#587217', floor: '#11170a', bg: '#0a0e06' },
  ghosts: 6,
  bases: [10, 30],
  start: { c: 20, r: 13 },
  slots: [[1, 15], [5, 3], [15, 3], [19, 15], [21, 1], [25, 13], [35, 13], [39, 1]],
  fruit: 'orange',
  fruitPoints: 2000,
};

/** A dense west side, a wide-open east side. */
const LEVEL_9: Level = {
  map: wide([
    '###########',
    '#.....###..',
    '#.###.###.#',
    '#.........#',
    '#.#######.#',
    '#...###...#',
    '###.###.###',
    '###........',
    '#####.#.##-',
    '###...#.#  ',
    '###.#.#.###',
    '###.#......',
    '###.#.###.#',
    '#.........#',
    '#.###.###.#',
    '#..........',
    '###########',
  ], [
    '###########',
    '#..........',
    '#.#.#######',
    '#...#######',
    '###.#######',
    '###........',
    '###.###.###',
    '###........',
    '#######.##-',
    '#.....#.#  ',
    '#.###.#.###',
    '#.....#....',
    '#.#.#.###.#',
    '#.#.#.....#',
    '#.#.#.#####',
    '#..........',
    '###########',
  ], [3, 13], [2]),
  theme: { neon: '#e35cff', top: '#2c1150', side: '#6f24a3', floor: '#150a26', bg: '#0c0617' },
  ghosts: 6,
  bases: [10, 30],
  start: { c: 20, r: 13 },
  slots: [[1, 3], [1, 15], [19, 3], [19, 15], [21, 3], [25, 9], [35, 9], [39, 3]],
  fruit: 'grapes',
  fruitPoints: 3000,
};

/** The final showdown. */
const LEVEL_10: Level = {
  map: wide([
    '###########',
    '#..........',
    '#.#.#####.#',
    '#.#.....#.#',
    '#.#.###.#.#',
    '#...###...#',
    '#.#####.###',
    '#..........',
    '#.#.#.#.##-',
    '#.#.#.#.#  ',
    '#.#.#.#.###',
    '#...#.#....',
    '#.###.###.#',
    '#.###.....#',
    '#.###.###.#',
    '#.........#',
    '###########',
  ], [
    '###########',
    '#.........#',
    '#.###.###.#',
    '#.....###..',
    '###.#######',
    '###........',
    '#####.#.###',
    '###...#....',
    '###.###.##-',
    '###.....#  ',
    '###.#.#.###',
    '#...#.#....',
    '#.#.#.###.#',
    '#.#...#...#',
    '#.#.###.###',
    '#..........',
    '###########',
  ], [1, 13], [3, 11]),
  theme: { neon: '#ffc93c', top: '#3a0d1a', side: '#8a1a2b', floor: '#17080e', bg: '#0d0408' },
  ghosts: 6,
  bases: [10, 30],
  start: { c: 20, r: 13 },
  slots: [[1, 11], [5, 3], [15, 3], [19, 11], [21, 1], [21, 15], [39, 1], [39, 15]],
  fruit: 'melon',
  fruitPoints: 5000,
};

export const LEVELS: Level[] = [LEVEL_1, LEVEL_2, LEVEL_3, LEVEL_4, LEVEL_5, LEVEL_6, LEVEL_7, LEVEL_8, LEVEL_9, LEVEL_10];

/** Rules that harden from level 6, when the ghosts wear their suits. */
export const rulesFor = (level: number) => {
  const suited = level >= 6;
  return {
    suited,
    ghostHp: suited ? 2 : 1,
    /** General speed of the game, for Pak and the ghosts alike (1 = first release). */
    pace: suited ? 0.9 : 0.8,
    /** How many ghosts may hunt Pak at once: the others wander, so that he is not surrounded. */
    hunters: suited ? 3 : 2,
    /** Chance that a ghost takes a wrong turn at a crossing. */
    blunder: suited ? 0.15 : 0.25,
    boltSpeed: suited ? 11 : 26,
    duration: suited ? { laser: 7, invisible: 5, freeze: 5 } : { laser: 8, invisible: 6, freeze: 6 },
  };
};
