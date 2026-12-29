// Server limits. Gameplay numbers live in src/shared/balance.js, which is a copy of the client's
// (npm run sync:shared in the client project; test/shared.test.ts fails when they differ).
export const GAME_SLUG = "summon-a-pet-army";

// Six players, one camp each (shared/layout.js PLOT_COUNT). The deploy workflow reads this line.
export const ROOM_MAX_CLIENTS = 6;

export const NAME_MAX = 24;
// The Bloxity look JSON relayed for the others to draw.
export const LOOK_MAX_LEN = 3500;
// Colyseus drops the whole connection for a WebSocket message above this.
export const MAX_PAYLOAD_BYTES = 8 * 1024;
// 10 positions + 8 punches or beats + buttons; well above honest play.
export const MAX_MESSAGES_PER_SECOND = 60;

export const TICK_MS = 100; // rules clock (shared/world.js tick)
export const PATCH_MS = 100; // roster updates to the clients
export const SAVE_EVERY_MS = 15_000; // a changed profile is stored at most this often
// How long a dropped connection keeps its camp, pets and place in the room.
export const RECONNECT_SECONDS = 60;
// How long a joined client may wait before it says it is ready to play.
export const READY_SECONDS = 40;

export const BOARD_SIZE = 10;
export const BOARD_EVERY_MS = 60_000;
export const REPORT_EVERY_MS = 30_000; // Bloxity leaderboards and stats
