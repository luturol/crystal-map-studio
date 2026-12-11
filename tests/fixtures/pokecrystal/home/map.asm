LoadTilesetGFX::
	ld a, [wMapTileset]
	cp TILESET_GRASS
	jr z, .load_roof
	jr .skip_roof

.load_roof
	farcall LoadMapGroupRoof

.skip_roof
	ret

Other::
	cp TILESET_ROOM
