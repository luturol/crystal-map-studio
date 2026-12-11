// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { AsmDocument } from './asm';
import { readEvents, readScript } from './events';

const parse = (text: string) => AsmDocument.fromBytes(new TextEncoder().encode(text));

const SCRIPT = `
	object_const_def
	const TOWN_LASS
	const TOWN_BALL

Town_MapScripts:
	def_scene_scripts
	scene_script TownScene, SCENE_TOWN_MEET

	def_callbacks

TownScene:
	end

TownLassScript:
	faceplayer
	applymovement TOWN_LASS, TownLassMovement
.Loop:
	end

TownBall:
	itemball POTION

TownHiddenEther:
	hiddenitem ETHER, EVENT_TOWN_ETHER

TownLassMovement:
	step UP
	step_end

TownLassText:
	text "Hello"
	done

Town_MapEvents:
	db 0, 0 ; filler

	def_warp_events

	def_coord_events
	coord_event  1,  8, SCENE_TOWN_MEET, TownScene

	def_bg_events
	bg_event  8, $9, BGEVENT_READ, TownSign ; a sign

	def_object_events
	object_event  6,  8, SPRITE_LASS, SPRITEMOVEDATA_WANDER, 1, 2, -1, DAY, PAL_NPC_RED, OBJECTTYPE_SCRIPT, 0, TownLassScript, -1
	object_event  7,  8, SPRITE_POKE_BALL, SPRITEMOVEDATA_STILL, 0, 0, -1, -1, 0, OBJECTTYPE_ITEMBALL, 0, TownBall, EVENT_TOWN_POTION
`;

describe('readEvents', () => {
  it('reads characters, signs and triggers', () => {
    const events = readEvents(parse(SCRIPT));
    expect(events?.triggers).toEqual([
      { position: { x: 1, y: 8 }, scene: 'SCENE_TOWN_MEET', script: 'TownScene' },
    ]);
    expect(events?.signs).toEqual([
      { position: { x: 8, y: 9 }, type: 'BGEVENT_READ', script: 'TownSign' },
    ]);
    expect(events?.characters[0]).toEqual({
      position: { x: 6, y: 8 },
      name: 'TOWN_LASS',
      sprite: 'SPRITE_LASS',
      movement: 'SPRITEMOVEDATA_WANDER',
      radiusX: '1',
      radiusY: '2',
      hourStart: '-1',
      hourEnd: 'DAY',
      palette: 'PAL_NPC_RED',
      type: 'OBJECTTYPE_SCRIPT',
      sightRange: '0',
      script: 'TownLassScript',
      flag: '-1',
    });
    expect(events?.characters[1]?.name).toBe('TOWN_BALL');
  });

  it('gives no names if their number does not match', () => {
    const events = readEvents(parse(SCRIPT.replace('\tconst TOWN_BALL\n', '')));
    expect(events?.characters.map(({ name }) => name)).toEqual([undefined, undefined]);
  });

  it.each([
    ['a position that is not a number', SCRIPT.replace('bg_event  8', 'bg_event  X')],
    ['a missing argument', SCRIPT.replace(', TownBall, EVENT', ', EVENT')],
    ['a missing list', SCRIPT.replace('\tdef_bg_events\n', '')],
    ['a condition', SCRIPT.replace('\tcoord_event', 'IF X\n\tcoord_event')],
  ])('gives up on %s', (_, text) => {
    expect(readEvents(parse(text))).toBeUndefined();
  });
});

describe('readScript', () => {
  it('finds labels, scenes, and lines that use characters', () => {
    expect(readScript(parse(SCRIPT), 'maps/Town.asm')).toEqual({
      path: 'maps/Town.asm',
      labels: [
        { name: 'TownScene', kind: 'script' },
        { name: 'TownLassScript', kind: 'script' },
        { name: 'TownBall', kind: 'item' },
        { name: 'TownHiddenEther', kind: 'hidden item' },
      ],
      scenes: ['SCENE_TOWN_MEET'],
      trainerClasses: [],
      mentions: [{ name: 'TOWN_LASS', line: 17 }],
    });
  });
});
