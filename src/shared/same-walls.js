// Maps that the player holds only under another name: a demo of the key plays in the level of the value.
// de_clan1_mill.bsp (maps.cs-bg.info, map 204) is byte for byte de_cpl_mill.bsp.
export const SAME_WALLS = { de_clan1_mill: 'de_cpl_mill' };

/** The map of the same walls that serves `map`, or null. */
export const sameWallsOf = (map) => (Object.hasOwn(SAME_WALLS, map) ? SAME_WALLS[map] : null);
