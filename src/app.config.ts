import cors from "cors";
import { defineServer, defineRoom, monitor, playground, WebSocketTransport } from "colyseus";

import { WorldRoom } from "./rooms/WorldRoom.js";
import { MAX_PAYLOAD_BYTES } from "./constants.js";

const server = defineServer({
  transport: new WebSocketTransport({ maxPayload: MAX_PAYLOAD_BYTES, pingInterval: 4000, pingMaxRetries: 3 }),

  rooms: {
    // The client calls joinOrCreate("world", ...); a full room spills into a new one.
    world: defineRoom(WorldRoom),
  },

  express: (app) => {
    // Readiness and liveness probe required by Bloxity hosting.
    app.get("/health", (_req, res) => {
      res.sendStatus(200);
    });

    // Bloxity injects CLIENT_ORIGIN in deployed environments; the wildcard is for local dev.
    app.use(cors({ origin: process.env.CLIENT_ORIGIN || "*" }));

    // Dev-only tooling, never in production.
    if (process.env.NODE_ENV !== "production") {
      app.use("/monitor", monitor());
      app.use("/", playground());
    }
  },
});

export default server;
