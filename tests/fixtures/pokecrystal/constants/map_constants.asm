; Synthetic project for Crystal Map Studio's tests. Not from any game.
MACRO newgroup
	const_skip
ENDM

MACRO map_const
	DEF \1_WIDTH EQU \2
ENDM

	const_def

	newgroup MEADOW ; 1
	map_const TEST_FIELD,   4, 3 ; 1
	map_const TEST_HOUSE_A, 2, 2 ; 2
	endgroup

	newgroup COAST ; 2
	map_const TEST_HOUSE_B, 2, 2 ; 1
	map_const TEST_BEACH,   3, $2 ; 2, whose block file is one byte short
	endgroup
