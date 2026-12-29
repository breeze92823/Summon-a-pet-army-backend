import { listen } from "@colyseus/tools";

import app from "./app.config.js";
import { connectDb } from "./db.js";
import { installRoomReporter } from "./legion-room-reporter.js";
import { flushReports, startPlatform } from "./platform.js";

// The database first (it never throws: without it, see db.ts), then PORT or 2567.
await connectDb();
await listen(app);
installRoomReporter(); // no-op outside a Bloxity deployment
startPlatform();

// SIGTERM: Colyseus shuts down gracefully (WorldRoom.onBeforeShutdown stores every profile and asks
// the players to move). The last scores and stats go out alongside.
process.once("SIGTERM", () => void flushReports());
