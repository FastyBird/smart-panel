const DIRECTIONS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;

export type WindDirection = (typeof DIRECTIONS)[number];

/** The compass point the wind blows from, by its meteorological degrees */
export const windDirection = (deg: number): WindDirection => DIRECTIONS[((Math.round(deg / 45) % 8) + 8) % 8];
