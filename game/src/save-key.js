// Проба не должна изменить рюкзак, мир или карту редактора основной игры.
export const trial = globalThis.location?.hash === '#rift';
export const storageKey = (key) => (trial ? 'rift.' + key : key);
