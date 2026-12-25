// Everything you can place or discover. Pure data, no graphics code.
//
// Units are "storybook units": Earth orbits the Sun at 36, the Sun has mass 1000.
// Sizes and distances are squeezed so everything fits on screen, but their ORDER is real.
//   m     mass (pull)            r     radius
//   warm  distance at which a planet gets as much heat as Earth does (stars only)
//   reach a planet's pull fades to nothing at this distance (see physics.js)
//   temps temperatures in kelvin: [when put down, what sunlight like Earth's makes of it (air and colour count), without any star]
//   former  what to say about it when it is too cold for lava or too warm for ice
//   next  what "Grow older" turns it into
//   around  it is built around a star (see World.build); if there is none yet, this kind is made

export const TABS = [
  ['stars', 'Stars'], ['weird', 'Weird'], ['planets', 'Planets'],
  ['rocks', 'Rocks'], ['clouds', 'Clouds'], ['mega', 'Mega'], ['boom', 'Boom!'], ['shoot', 'Shoot!'],
];

const star = (tab, name, m, r, warm, c, fact, more) => ({ tab, name, group: 'star', m, r, warm, skin: { t: 'star', c }, fact, ...more });
const dead = (name, m, r, warm, skin, fact, more) => ({ tab: 'weird', name, group: 'dead', m, r, warm, skin, fact, ...more });
const planet = (name, m, r, temps, skin, fact, more) => ({ tab: 'planets', name, group: 'planet', m, r, temps, reach: Math.max(5, r * 6), skin, fact, ...more });

export const KINDS = {
  // ---------- stars: colours run from cool red to hot blue, like real ones ----------
  reddwarf: star('stars', 'Red Dwarf', 350, 3, 15, ['#c93a2b', '#f0573a', '#ff8a5c'],
    'Small, cool and red. It is the most common kind of star. It can shine for trillions of years!'),
  orange: star('stars', 'Orange Star', 750, 4.8, 27, ['#e8702a', '#ff9440', '#ffc06b'],
    'A calm star, a bit smaller than our Sun. It lives longer than the Sun, too.', { next: 'redgiant' }),
  yellow: star('stars', 'Yellow Star', 1000, 6, 36, ['#f5a623', '#ffcf3f', '#fff0a0'],
    'A star like our Sun. It is a giant ball of hot, glowing gas!', { next: 'redgiant' }),
  blue: star('stars', 'Blue Giant', 4000, 10, 110, ['#4aa3ff', '#8fd0ff', '#e6f7ff'],
    'Huge, super hot and very bright. It burns its fuel so fast that it does not live long.', { next: 'supergiant' }),
  redgiant: star('stars', 'Red Giant', 950, 27, 125, ['#d9432a', '#f56b3d', '#ffa15e'],
    'An old star that puffed up like a balloon. Our Sun will do this in about 5 billion years!', { next: 'whitedwarf' }),
  supergiant: star('stars', 'Red Supergiant', 3500, 36, 170, ['#b8281f', '#e2452d', '#ff7a48'],
    'One of the biggest stars there are. One day it will go KABOOM!', { next: 'supernova' }),
  heartbeat: star('stars', 'Heartbeat Star', 2200, 12, 90, ['#f0b030', '#ffdc6a', '#fffbd0'],
    'It swells and shrinks as if it is breathing. Its beat helps us measure how far away galaxies are.', { next: 'supergiant', pulse: 1 }),
  windy: star('stars', 'Windy Star', 3800, 6, 100, ['#5b7cff', '#a0b4ff', '#f2f0ff'],
    'A Wolf-Rayet star. It is so hot and fierce that it blows its own outside away!', { next: 'hypernova', wind: 1 }),
  browndwarf: star('stars', 'Brown Dwarf', 90, 3.1, 5, ['#6e2f3a', '#93404a', '#b85a55'],
    'Too big to be a planet, too small to be a star. It only glows a little.', { dim: 1 }),
  babystar: star('stars', 'Baby Star', 500, 4, 20, ['#ff7043', '#ffa260', '#ffd9a0'],
    'A star being born! Gas and dust swirl around it, and jets shoot out from the top and bottom.', { next: 'grownup', disc: 'dust', jets: 1 }),
  twins: { tab: 'stars', name: 'Twin Stars', recipe: 1, icon: ['yellow', 'reddwarf'],
    fact: 'Two stars dancing around each other. Almost half of all stars like the Sun have a partner!' },

  // ---------- star leftovers and gravity monsters ----------
  whitedwarf: dead('White Dwarf', 700, 1.3, 9, { t: 'star', c: ['#a9d6f5', '#dff3ff', '#ffffff'] },
    'The hot heart left over from a star like the Sun. It is as small as Earth, but almost as heavy as the Sun!'),
  neutron: dead('Neutron Star', 1400, 0.9, 7, { t: 'star', c: ['#7fc4ff', '#c4e6ff', '#ffffff'] },
    'The squashed middle of an exploded star. It is only as wide as a city, but heavier than the Sun!'),
  pulsar: dead('Pulsar', 1450, 0.9, 9, { t: 'star', c: ['#62e0e8', '#b8fbff', '#ffffff'] },
    'A spinning neutron star. Its beams sweep around like a lighthouse!', { beams: 1, next: 'neutron' }),
  magnetar: dead('Magnetar', 1500, 1, 8, { t: 'star', c: ['#ff5fa8', '#ffa6d0', '#ffffff'] },
    'The strongest magnet in the universe! Sometimes its crust cracks and it lets out a giant flash.', { field: 1, next: 'neutron' }),
  blackhole: { tab: 'weird', name: 'Black Hole', group: 'hole', m: 5000, r: 2.6, skin: { t: 'hole', c: ['#ff7a2f', '#ffc24d', '#fff3c4'] },
    fact: 'Its pull is so strong that not even light can get out! We see the hot gas that swirls around it.' },
  quasar: { tab: 'weird', name: 'Quasar', group: 'hole', m: 13000, r: 6, warm: 200, jets: 2, skin: { t: 'hole', c: ['#5aa8ff', '#a9dcff', '#ffffff'] },
    fact: 'A gigantic black hole having a feast. It can shine brighter than all the stars in its galaxy!' },
  wormhole: { tab: 'weird', name: 'Wormhole', group: 'worm', m: 0, r: 3.2, skin: { t: 'worm', c: ['#1d9b8a', '#48d6b4', '#d6fff0'] },
    fact: 'A shortcut through space! Nobody has ever found one. So far it is only an idea from maths.' },

  // ---------- planets ----------
  rocky: planet('Rocky World', 6, 0.9, [440, 273, 35], { t: 'rock', c: ['#6f6a70', '#96908f', '#bdb5aa'] },
    'A bare ball of rock full of craters, a bit like Mercury.'),
  living: planet('Living World', 60, 1.4, [288, 288, 36], { t: 'living', c: ['#1f6fc2', '#3fa0e0', '#e9cf8a', '#4fae4e', '#8a7a55'], tilt: 0.41 },
    'A world with oceans, land and air, like our Earth. Not too hot, not too cold!', { air: 1, reach: 7 }),
  desert: planet('Desert World', 18, 1.05, [210, 268, 30], { t: 'rock', c: ['#a8472a', '#d0693a', '#e89a5e'], caps: 1, tilt: 0.44 },
    'Dry, dusty and rusty red, like Mars. Its dust storms can cover the whole planet!'),
  cloudy: planet('Cloudy World', 50, 1.3, [737, 585, 45], { t: 'cloudy', c: ['#c98a3c', '#e6b45c', '#f7dda0'] },
    'Thick clouds trap the heat like a blanket. Venus is hot enough to melt lead!', { air: 1 }),
  lava: planet('Lava World', 14, 1.2, [1500, 280, 40], { t: 'rock', c: ['#3a2430', '#53303a', '#6e4044'], heat: 2 },
    'So close to its star that the rock melts into a sea of lava!', { former: 'It cooled down! The sea of lava turned into hard, dark rock.' }),
  ice: planet('Ice World', 9, 1.1, [100, 224, 30], { t: 'ice', c: ['#8cc7e0', '#c0e6f2', '#f4fcff', '#b56a4a'] },
    'Covered in ice. There may be a secret ocean hiding underneath!', { former: 'It got too warm! The ice is melting into one big ocean.' }),
  eyeball: planet('Eyeball World', 50, 1.3, [265, 265, 36], { t: 'eyeball', c: ['#2f86cf', '#58a65a', '#c8a56a', '#e3f4fa'] },
    'One side always looks at its star. The ice melts there and makes an eye! Scientists think these could be real.', { locked: 1, air: 1 }),
  gas: planet('Gas Giant', 200, 2.9, [165, 342, 110], { t: 'bands', c: ['#b8794a', '#e5b987', '#f6e3c0', '#cf9460', '#d4553a'], n: 11, spot: 1 },
    'A huge ball of gas with no ground to stand on, like Jupiter. Its storms can be bigger than Earth!', { gas: 1, air: 1 }),
  ringed: planet('Ringed Giant', 110, 2.8, [134, 406, 85], { t: 'bands', c: ['#d9b36c', '#efd391', '#f8e8b8', '#e4c27c', '#caa05c'], n: 9, tilt: 0.47, ring: ['#cdb07a', '#efe0b0', '#a98f66'] },
    'A giant with beautiful rings, like Saturn. The rings are billions of pieces of ice and rock!', { gas: 1, air: 1 }),
  icegiant: planet('Ice Giant', 80, 2, [74, 245, 66], { t: 'bands', c: ['#3a78d6', '#4f93e8', '#6db0f2', '#4587df', '#2f62b8'], n: 5, spot: 1 },
    'Cold, blue and windy, like Neptune. Deep inside it may rain diamonds!', { gas: 1, air: 1 }),
  dwarf: planet('Dwarf Planet', 3, 0.65, [44, 262, 20], { t: 'rock', c: ['#a07a62', '#cfae90', '#f3e4d0'], caps: 1 },
    'A small round world that shares its path with lots of other things, like Pluto.'),
  moon: { tab: 'planets', name: 'Moon', group: 'moon', m: 0, r: 0.42, temps: [250, 250, 25], skin: { t: 'rock', c: ['#85858f', '#aeb0b8', '#d9dadd'] },
    fact: 'Put it next to a planet and it goes around and around. But not TOO close!' },
  rogue: planet('Lost Planet', 22, 1.5, [50, 260, 50], { t: 'bands', c: ['#28405e', '#34557a', '#486f96', '#2f4c6e', '#1e3049'], n: 5 },
    'A planet with no star! It got kicked out of its home and drifts alone in the dark.', { drift: 1, air: 1 }),

  // ---------- small stuff ----------
  comet: { tab: 'rocks', name: 'Comet', group: 'rock', m: 0, r: 0.45, comet: 1, skin: { t: 'lump', c: ['#6b7f8f', '#9fb6c4', '#dff0f7'] },
    fact: 'A dirty snowball! Near a star it grows two tails, and they always point away from the star.' },
  asteroid: { tab: 'rocks', name: 'Asteroid', group: 'rock', m: 0, r: 0.5, skin: { t: 'lump', c: ['#5c4b40', '#85705f', '#ad9680'] },
    fact: 'A lumpy space rock left over from when the planets were made.' },
  visitor: { tab: 'rocks', name: 'Star Traveller', group: 'rock', m: 0, r: 0.5, skin: { t: 'cigar', c: ['#6a3a30', '#96544a', '#b97766'] },
    fact: 'A rock from another star! It zooms past once and never comes back. We first saw one in 2017.' },
  belt: { tab: 'rocks', name: 'Asteroid Belt', recipe: 1, icon: ['asteroid', 'asteroid', 'asteroid'],
    fact: 'A ring of space rocks around a star. Real belts are so empty that spaceships fly right through!' },
  icebelt: { tab: 'rocks', name: 'Icy Belt', recipe: 1, icon: ['comet', 'dwarf', 'comet'],
    fact: 'Far from the Sun there is a ring of frozen lumps, called the Kuiper Belt. Pluto lives there!' },

  // ---------- clouds, and things so far away that they sit in the sky ----------
  nursery: { tab: 'clouds', name: 'Star Nursery', group: 'cloud', m: 0, r: 15, skin: { t: 'cloud', shape: 'blob', c: ['#c43d6b', '#ee6f8e', '#ffb3b0', '#4fb0c6'] },
    fact: 'A giant cloud of gas and dust. Gravity squeezes it into baby stars. Wait and watch!' },
  darkcloud: { tab: 'clouds', name: 'Dark Cloud', group: 'cloud', m: 0, r: 14, skin: { t: 'cloud', shape: 'pillars', dense: 1, c: ['#2b1f2b', '#47313a', '#6b473f', '#8a5f48'] },
    fact: 'So much dust that light cannot get through. New stars may be hiding inside.' },
  planetary: { tab: 'clouds', name: 'Star Bubble', group: 'cloud', m: 0, r: 13, skin: { t: 'cloud', shape: 'shell', c: ['#3fd0c0', '#8af0d0', '#f2785a', '#d9484f'] },
    fact: 'When a star like the Sun gets old, it gently blows off its outside. It is called a planetary nebula.' },
  remnant: { tab: 'clouds', name: 'Supernova Cloud', group: 'cloud', m: 0, r: 16, skin: { t: 'cloud', shape: 'threads', c: ['#ff8a3d', '#ffd05c', '#59c3e8', '#e0505f'] },
    fact: 'The mess after a star explodes. The iron in your blood was made by exploding stars!' },
  galaxy: { tab: 'clouds', name: 'Galaxy', group: 'sky', m: 0, r: 130, skin: { t: 'galaxy', c: ['#5a8fe0', '#a5cdf5', '#ffe9b0'] },
    fact: 'Billions and billions of stars in one giant whirl. We live in one called the Milky Way.' },
  crash: { tab: 'clouds', name: 'Galaxy Crash', group: 'sky', m: 0, r: 120, skin: { t: 'galaxy', two: 1, c: ['#d06a9a', '#f3b0c4', '#fff0c0'] },
    fact: 'Two galaxies bumping into each other. The stars almost never hit, because space is so empty.' },
  cluster: { tab: 'clouds', name: 'Star Cluster', group: 'sky', m: 0, r: 70, skin: { t: 'cluster', c: ['#ffb765', '#ffe6a8', '#cfe6ff'] },
    fact: 'A ball of hundreds of thousands of very old stars, all held together by gravity.' },

  // ---------- giant things that nobody has built yet, but people have really thought about ----------
  dyson: { tab: 'mega', name: 'Dyson Sphere', recipe: 1, around: 'yellow',
    fact: 'Millions of solar panels all around a star, to catch nearly all of its light. The planets outside get dark and very cold! Astronomers have searched for these, but found none so far.' },
  ringworld: { tab: 'mega', name: 'Ringworld', recipe: 1, around: 'yellow',
    fact: 'A ring around a whole star, with land and seas on the inside. It has room for millions of Earths! It spins, and that keeps your feet on the ground. So far it only exists in stories.' },
  engine: { tab: 'mega', name: 'Star Engine', recipe: 1, around: 'yellow',
    fact: 'A giant mirror that lets a star push itself along with its own light! Slowly it flies away, and its planets come too. It is only an idea so far.' },
  city: { tab: 'mega', name: 'Space City', group: 'rock', m: 0, r: 0.8, skin: { t: 'city', c: ['#5f7186', '#a9bac9', '#ffd977'], tilt: 0.5 },
    fact: 'A spinning tube with houses, parks and lakes on the inside. The spin feels just like gravity! Scientists made plans for cities like this in the 1970s.' },

  // ---------- little shows ----------
  b_supernova: { tab: 'boom', name: 'Supernova', recipe: 1, icon: ['supergiant'], c: '#ff8a3d',
    fact: 'A giant star runs out of fuel, falls in on itself and explodes!' },
  b_hypernova: { tab: 'boom', name: 'Gamma-Ray Burst', recipe: 1, icon: ['windy'], c: '#b58cff',
    fact: 'The brightest explosion in the universe! Two super beams shoot out while a black hole is born.' },
  b_kilonova: { tab: 'boom', name: 'Gold Maker', recipe: 1, icon: ['neutron', 'neutron'], c: '#ffd23f',
    fact: 'Two neutron stars crash and make lots of gold. It is called a kilonova!' },
  b_merger: { tab: 'boom', name: 'Black Hole Dance', recipe: 1, icon: ['blackhole', 'blackhole'], c: '#6fd3ff',
    fact: 'Two black holes spin together and make waves in space itself!' },
  b_tidal: { tab: 'boom', name: 'Star Spaghetti', recipe: 1, icon: ['blackhole', 'yellow'], c: '#ff6b5c',
    fact: 'A star gets too close to a black hole and is pulled into a long noodle!' },
  b_vampire: { tab: 'boom', name: 'Star Vampire', recipe: 1, icon: ['blackhole', 'blue'], c: '#e0457b',
    fact: 'A black hole slowly slurps gas from the star next to it.' },
  b_nova: { tab: 'boom', name: 'Nova', recipe: 1, icon: ['whitedwarf', 'orange'], c: '#8fe0ff',
    fact: 'A white dwarf steals gas from its neighbour until the gas goes POP! Then it starts again.' },
  b_crash: { tab: 'boom', name: 'Planet Crash', recipe: 1, icon: ['desert', 'living'], c: '#ff9d5c',
    fact: 'Two planets smash together. This is probably how our Moon was made!' },
  b_ring: { tab: 'boom', name: 'Ring Maker', recipe: 1, icon: ['icegiant', 'moon'], c: '#d9e07a',
    fact: 'A moon gets too close to its planet and is pulled apart into rings!' },
  b_meteors: { tab: 'boom', name: 'Meteor Rain', recipe: 1, icon: ['asteroid', 'asteroid'], c: '#ffb35c',
    fact: 'Lots of space rocks falling at once. On Earth, small ones burn up as shooting stars.' },
  b_storm: { tab: 'boom', name: 'Solar Storm', recipe: 1, icon: ['yellow'], c: '#ffe14d',
    fact: 'Every star here burps out hot gas! If it hits a planet with air, look for glowing lights.' },
};

// Things to shoot through space, from tiny to huge. `kind` says how each one looks and behaves once it is out there.
// `real` is its mass in kg and radius in km; the big ones weigh the same as their kind does in real.js.
const lump = (...c) => ({ t: 'lump', c });
export const SHOTS = {
  sand: { name: 'Grain of Sand', kind: 'asteroid', r: 0.12, skin: lump('#a8843f', '#dcb765', '#f8e3a6'), real: [1e-6, 5e-7],
    fact: 'So small that you can hardly see it. But at almost the speed of light, it hits harder than a huge bomb!' },
  ball: { name: 'Bowling Ball', kind: 'asteroid', r: 0.16, skin: { t: 'rock', c: ['#2a2350', '#43388a', '#6a5cc4'] }, real: [7, 1.1e-4],
    fact: 'Heavy enough to knock over ten pins. In space nothing slows it down, so it just keeps rolling along!' },
  boulder: { name: 'House-Size Rock', kind: 'asteroid', r: 0.22, skin: lump('#5a5048', '#8a7c6e', '#b9ab98'), real: [1.2e7, 0.01],
    fact: 'A rock like this exploded in the air above Russia in 2013. The bang broke thousands of windows!' },
  dino: { name: 'Dinosaur Asteroid', kind: 'asteroid', r: 0.32, skin: lump('#4a3530', '#7a5348', '#a87a62'), real: [1e15, 5],
    fact: 'As big as a city. One like this hit Earth 66 million years ago and ended the time of the dinosaurs.' },
  moonshot: { name: 'Moon Twin', kind: 'moon', fact: 'As big and heavy as our Moon. If it hits a planet, it is a very bad day for both!' },
  earthshot: { name: 'Earth Twin', kind: 'living', fact: 'A whole planet on the loose! It takes a gigantic push to get something this heavy moving.' },
  jupitershot: { name: 'Jupiter Twin', kind: 'gas', fact: 'Heavier than all the other planets together. It tugs on everything it passes.' },
  sunshot: { name: 'Sun Twin', kind: 'yellow', fact: 'A whole star flying by! Its pull can throw planets out of their paths without even touching them.' },
};

// Things you cannot pick from the tray: you have to make them happen.
export const SECRETS = {
  supernova: { name: 'Supernova!', c: '#ff8a3d', icon: ['supergiant'], fact: 'A giant star exploded! For a few weeks it can outshine a whole galaxy.', hint: 'Make a huge star grow older' },
  hypernova: { name: 'Gamma-Ray Burst!', c: '#b58cff', icon: ['windy'], fact: 'Two super beams and a brand new black hole!', hint: 'Make a windy star grow older' },
  whitenova: { name: 'White Dwarf Boom!', c: '#c4ecff', icon: ['whitedwarf', 'whitedwarf'], fact: 'A white dwarf got too heavy and blew up completely. Nothing is left!', hint: 'Give a white dwarf too much to eat' },
  nova: { name: 'Nova!', c: '#8fe0ff', icon: ['whitedwarf', 'orange'], fact: 'Stolen gas exploded on the white dwarf. It can happen again and again!', hint: 'Put a white dwarf very close to a star' },
  kilonova: { name: 'Kilonova!', c: '#ffd23f', icon: ['neutron', 'neutron'], fact: 'Crashing neutron stars made gold! The gold in rings may come from crashes like this.', hint: 'Crash two neutron stars' },
  waves: { name: 'Space Waves!', c: '#6fd3ff', icon: ['blackhole', 'blackhole'], fact: 'Gravitational waves! Space itself wobbled. We first felt some on Earth in 2015.', hint: 'Bring two black holes together' },
  tidal: { name: 'Star Spaghetti!', c: '#ff6b5c', icon: ['blackhole', 'yellow'], fact: 'The black hole pulled the star into a noodle. Scientists really call it spaghettification!', hint: 'Drop a star next to a black hole' },
  vampire: { name: 'Star Vampire!', c: '#e0457b', icon: ['blackhole', 'blue'], fact: 'Gas is flowing from the star into its hungry neighbour.', hint: 'Put a star near a black hole, but not too near' },
  collapse: { name: 'Too Heavy!', c: '#9aa8c9', icon: ['neutron', 'blackhole'], fact: 'The neutron star got too heavy and squashed itself into a black hole!', hint: 'Keep feeding a neutron star' },
  straggler: { name: 'Star Hug!', c: '#8fd0ff', icon: ['reddwarf', 'orange'], fact: 'Two stars became one bigger, bluer star. It looks young again! It is called a blue straggler.', hint: 'Push two stars together' },
  gulp: { name: 'Planet Snack!', c: '#ffb03a', icon: ['redgiant', 'rocky'], fact: 'The star swallowed a planet! Astronomers saw this really happen in 2023.', hint: 'Drop a planet into a star' },
  impact: { name: 'Giant Crash!', c: '#ff9d5c', icon: ['desert', 'living'], fact: 'Two worlds crashed and a new moon was born from the pieces!', hint: 'Crash two planets of about the same size' },
  rings: { name: 'New Rings!', c: '#d9e07a', icon: ['icegiant', 'moon'], fact: 'The planet pulled its moon to pieces. Now it has rings!', hint: 'Put a moon too close to a big planet' },
  crater: { name: 'Bonk!', c: '#ffb35c', icon: ['asteroid', 'living'], fact: 'A space rock hit a planet! A very big one ended the time of the dinosaurs.', hint: 'Drop an asteroid on a planet' },
  aurora: { name: 'Sky Lights!', c: '#6ff0a8', icon: ['yellow', 'living'], fact: 'Auroras! Wind from the star makes the air glow near the poles.', hint: 'Set off a solar storm near a planet with air' },
  tails: { name: 'Comet Tails!', c: '#a8e8ff', icon: ['comet'], fact: 'The comet got warm. One tail is dust and the other is blue glowing gas.', hint: 'Watch a comet fly close to a star' },
  snowball: { name: 'Snowball World!', c: '#d8f3ff', icon: ['living', 'ice'], fact: 'Without enough starlight, the oceans froze. Long ago Earth may have been a snowball too!', hint: 'Move a living world far from its star' },
  melt: { name: 'Meltdown!', c: '#ff6a2a', icon: ['living', 'lava'], fact: 'Too close to the star! The ground melted into lava.', hint: 'Move a rocky planet very close to a star' },
  hotgiant: { name: 'Hot Jupiter!', c: '#ff8f6b', icon: ['gas', 'yellow'], fact: 'The star blows this giant’s air away like a comet tail. The first planets found around stars like the Sun were hot giants!', hint: 'Put a gas giant very close to a star' },
  life: { name: 'Just Right!', c: '#7bdc6a', icon: ['living'], fact: 'This world is in the comfy zone. Water can stay wet, so maybe something could live here!', hint: 'Keep a living world in the green zone' },
  birth: { name: 'A Star Is Born!', c: '#ff8aa0', icon: ['nursery', 'babystar'], fact: 'Gravity squeezed the cloud until a new star lit up!', hint: 'Watch a star nursery for a while' },
  grown: { name: 'All Grown Up!', c: '#ffd86a', icon: ['babystar', 'yellow'], fact: 'The baby star is a real star now. The dust around it turned into planets!', hint: 'Let a baby star grow older' },
  jump: { name: 'Space Jump!', c: '#48d6b4', icon: ['wormhole', 'rocky'], fact: 'It went in one end and came out of the other! (Only pretend, as far as we know.)', hint: 'Send something into a wormhole' },
  flash: { name: 'Radio Burst!', c: '#ff8fc4', icon: ['magnetar'], fact: 'Magnetars can send out radio flashes that we hear from other galaxies!', hint: 'Tickle a magnetar' },
  eclipse: { name: 'Eclipse!', c: '#ffc94d', icon: ['moon', 'yellow'], fact: 'The moon’s shadow fell on its planet. If you stood there, the day would turn dark!', hint: 'Give a planet a moon and wait' },
  buster: { name: 'Planet Buster!', c: '#ff7a4d', icon: ['asteroid', 'rocky'], fact: 'You broke a whole planet! Its own gravity holds it together, so that takes a gigantic amount of energy.', hint: 'Shoot a planet hard enough to break it' },
  dinosaurs: { name: 'Bye, Dinosaurs!', c: '#e8935a', icon: ['asteroid', 'living'], fact: 'A rock like this ended the time of the big dinosaurs. Some small ones lived on: we call them birds!', hint: 'Shoot the Dinosaur Asteroid at a living world' },
  grain: { name: 'Mighty Grain!', c: '#f0cf7a', icon: ['asteroid', 'moon'], fact: 'One tiny grain of sand hit like a huge bomb! The closer to the speed of light, the harder the hit.', hint: 'Hit a planet or moon with sand at almost light speed' },
  goodnight: { name: 'Goodnight, Star!', c: '#a9d6f5', icon: ['redgiant', 'whitedwarf'], fact: 'The star blew off its outside. The hot middle is now a white dwarf, about as big as Earth. Our Sun will do this too!', hint: 'Let a red giant grow older' },
  lost: { name: 'Lost in Space!', c: '#7f9cc4', icon: ['rogue'], fact: 'This planet left its home forever. There may be billions of lost planets drifting between the stars!', hint: 'Make a planet fly far, far away' },
  thaw: { name: 'Second Chance!', c: '#9be08a', icon: ['ice', 'living'], fact: 'The snowball melted and the oceans are back! Gas from volcanoes may have warmed up a frozen Earth long ago.', hint: 'Freeze a living world, then warm it up again' },
  trickshot: { name: 'Trick Shot!', c: '#5fe0c8', icon: ['asteroid', 'wormhole'], fact: 'In one end and out of the other, still flying! (Only pretend, as far as we know.)', hint: 'Shoot something into a wormhole' },
  catcher: { name: 'Comet Catcher!', c: '#b4e4ff', icon: ['asteroid', 'comet'], fact: 'You hit a comet! In 2005 scientists did it too, with a space probe, to see what was inside.', hint: 'Hit a comet with a shot' },
  shave: { name: 'Close Shave!', c: '#ffb87a', icon: ['desert', 'rocky'], fact: 'The planets scraped past each other and flew on! They were too fast to stick together.', hint: 'Make two fast planets scrape past each other' },
  swallow: { name: 'Down the Hole!', c: '#a98be0', icon: ['rocky', 'blackhole'], fact: 'The black hole swallowed a planet. Not even light can get back out!', hint: 'Drop a planet into a black hole' },
  icemelt: { name: 'Big Thaw!', c: '#7cc8f0', icon: ['ice', 'yellow'], fact: 'The ice turned into water! When our Sun gets old and huge, icy moons far away may melt like this.', hint: 'Move an ice world close to a star' },
  triplets: { name: 'Triplets!', c: '#ff9fc0', icon: ['babystar', 'babystar', 'babystar'], fact: 'Three stars from one cloud! Many stars have brothers and sisters. The stars closest to our Sun are a group of three.', hint: 'Let one star nursery make three stars' },
};

export const info = id => KINDS[id] || SECRETS[id] || SHOTS[id];
