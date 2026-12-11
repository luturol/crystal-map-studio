	object_const_def
	const TESTFIELD_GIRL
	const TESTFIELD_BALL

TestField_MapScripts:
	def_scene_scripts
	scene_script TestFieldScene, SCENE_TESTFIELD_START

	def_callbacks

TestFieldScene:
	end

TestFieldGirlScript:
	turnobject TESTFIELD_GIRL, UP
	end

TestFieldBall:
	itemball POTION

TestFieldSign:
	jumptext TestFieldSignText

TestFieldSignText:
	text "A field"
	done

TestField_MapEvents:
	db 0, 0 ; filler

	def_warp_events
	warp_event  6,  1, TEST_HOUSE_A, 1

	def_coord_events
	coord_event  0,  5, SCENE_TESTFIELD_START, TestFieldScene

	def_bg_events
	bg_event  3,  3, BGEVENT_READ, TestFieldSign

	def_object_events
	object_event  1,  5, SPRITE_GIRL, SPRITEMOVEDATA_RIGHT, 0, 0, -1, -1, 0, OBJECTTYPE_SCRIPT, 0, TestFieldGirlScript, -1
	object_event  2,  2, SPRITE_BALL, SPRITEMOVEDATA_STILL, 0, 0, -1, -1, PAL_NPC_BLUE, OBJECTTYPE_ITEMBALL, 0, TestFieldBall, EVENT_TEST_BALL
