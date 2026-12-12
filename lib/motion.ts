/** The app's easing for what opens and moves. */
export const EASE = [0.32, 0.72, 0, 1] as const;

/** The spring a sheet or card rises on. */
export const SHEET_SPRING = { type: "spring" as const, stiffness: 300, damping: 32, mass: 0.9 };
