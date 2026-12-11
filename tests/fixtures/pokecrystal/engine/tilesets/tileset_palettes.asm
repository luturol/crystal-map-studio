LoadSpecialMapPalette:
	ld a, [wMapTileset]
	cp TILESET_ROOM
	jr z, .room
	jr .do_nothing

.room
	ld a, [wEnvironment]
	and $7
	cp TOWN
	jr z, .do_nothing
	call LoadRoomPalette
	scf
	ret

.do_nothing
	and a
	ret

LoadRoomPalette:
	ld a, BANK(wBGPals1)
	ld de, wBGPals1
	ld hl, RoomPalette
	ld bc, 8 palettes
	call FarCopyWRAM
	ret

RoomPalette:
INCLUDE "gfx/tilesets/room.pal"
