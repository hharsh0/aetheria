// The steps of the story, in order. The current step is simply the first one that is not done, so players
// may solve things out of order without breaking anything. `at` tells the guiding petals where to drift.
import { SAKURA, SANCTUM } from '../shared/sites.js';
import { ISLE } from './abilities.js';

const mid = (p) => [p[0] + .5, p[1], p[2] + .5];
export const STEPS = [
  { id: 'look', text: (G) => (G.input.free ? 'Hold the right button and drag to look around' : 'Move the mouse to look around'), done: (J) => J.flag.look || J.solved.size > 0 },
  { id: 'move', keys: 'WASD', text: () => 'Walk', done: (J) => J.flag.move || J.solved.size > 0 },
  { id: 'path', text: () => 'Something is glowing at the foot of the steps', at: () => [12.5, 66, 91], done: (J) => J.feathers.has(0) || J.solved.has('melody') },
  { id: 'melody', thread: 1, name: 'The silent chimes', isle: ISLE.SAKURA, keys: 'E', text: () => 'Listen to the carved stone, then ring the three chimes in the same order', at: () => mid(SAKURA.harp), done: (J) => J.solved.has('melody'),
    hints: ['Each chime shines as its note plays. Watch where the light goes.', 'Use the gold-footed stone to hear the melody again, as often as you like.', (J) => 'The order is ' + J.tune.map((i) => ['left', 'middle', 'right'][i]).join(', ') + ', seen from the steps.'] },
  { id: 'glide', keys: 'Space', text: () => 'Jump from somewhere high, then hold to glide', at: () => [12.5, 75, 108], done: (J) => J.flag.glide || J.solved.has('hoops') || J.G.marks.awake.has(ISLE.SAKURA) },
  { id: 'pillar', thread: 2, name: 'The chime out of reach', isle: ISLE.SAKURA, keys: 'Right click', text: () => 'One chime hangs too high to ring. Build your way up to it', at: () => [SAKURA.pillar.x + .5, 70, SAKURA.pillar.z + .5], done: (J) => J.solved.has('pillar'),
    hints: ['Stand beside the pillar. Your blocks are at the bottom of the screen.', 'Look straight down, jump, and place a block under your feet. Repeat.', 'About four blocks up you can reach it. Look at the chime and press E.'] },
  { id: 'hoops', thread: 3, name: 'The petal run', isle: ISLE.SAKURA, keys: 'Space', text: () => 'Step onto the wind geyser, then hold to glide through all six petal hoops', at: () => mid(SAKURA.geyser), done: (J) => J.solved.has('hoops'),
    hints: ['Walk onto the geyser and keep holding W. Once you are in the air, hold Space too.', 'Look level, not down. Looking down makes you dive.', 'Hoops you pass now stay lit, even after landing. Take as many flights as you need.'] },
  { id: 'wake1', keys: 'E', text: () => 'The waystone is listening. Wake it', at: (J) => J.stone(ISLE.SAKURA), done: (J) => J.G.marks.awake.has(ISLE.SAKURA) },
  { id: 'cross', text: () => 'The bridge is mending. Cross to the Sanctuary', at: () => [6.5, 66, 58], done: (J) => J.flag.sanctum || J.solved.has('rings') },
  { id: 'rings', thread: 1, name: 'The stopped sky', isle: ISLE.SANCTUARY, keys: 'E', text: () => 'Turn the three carved stones until every star on the great rings points straight up', at: () => mid(SANCTUM.pedestals[1]), done: (J) => J.solved.has('rings'),
    hints: ['Look up as you turn a stone. Some stones move two rings at once.', 'Only the right stone moves the innermost ring, so set that one first.', (J) => J.ringAnswer()] },
  { id: 'wake0', keys: 'E', text: () => 'The Sanctuary waystone is stirring. Wake it', at: (J) => J.stone(ISLE.SANCTUARY), done: (J) => J.G.marks.awake.has(ISLE.SANCTUARY) },
];
export const THREADS_OF = { [ISLE.SAKURA]: ['melody', 'pillar', 'hoops'], [ISLE.SANCTUARY]: ['rings'] };
/** Shown on the star chart. Clues, not map markers. */
export const FEATHER_CLUES = ['At the foot of the steps', 'Where a broken tower meets the sky', 'Resting on a mossy arch', 'In the crown of the great sakura', 'Above the waterfall', 'On the temple’s stone ring', 'A guardian wears it', 'Where the western water falls', 'Where the eastern water falls', 'Where the northern water falls'];
export const ISLE_CLUES = ['The Astrolabe stopped, and the sky with it.', 'The wind is silent here.', 'The springs ran dry.', 'The spires went dark.', 'The hollow fell asleep.', 'The heart went cold.', 'Even the wind is frozen.'];
