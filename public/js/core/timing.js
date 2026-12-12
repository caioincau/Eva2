// The scripts count original game frames. Only menus use the faster browser clock.
export const FRAME_MS = 37;
export const MENU_MS = 1000 / 60;
export const menuFrames = frames => Math.round(frames * FRAME_MS / MENU_MS);
