	const_def
	const ROOF_RED ; 0

MapGroupRoofs:
	table_width 1
	db -1       ; 0
	db ROOF_RED ; 1
	db -1       ; 2

Roofs:
	table_width 9 * 16
INCBIN "gfx/tilesets/roofs/red.2bpp"
