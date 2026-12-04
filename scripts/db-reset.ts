/** npm run db:reset  - deletes the local PGlite database so the next start loads fresh sample data. */
import { rmSync } from "node:fs";

rmSync(".data/pglite", { recursive: true, force: true });
console.log("Local database deleted. It will be recreated the next time the app starts.");
