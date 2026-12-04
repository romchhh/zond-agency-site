/**
 * Prefer: npm run cms:seed
 * This wrapper keeps older deploy scripts working.
 */
import { spawnSync } from "node:child_process";

const force = process.argv.includes("--force");
const args = ["tsx", "scripts/cms-seed.ts", ...(force ? ["--force"] : [])];
const result = spawnSync("npx", args, { stdio: "inherit", shell: process.platform === "win32" });
process.exit(result.status ?? 1);
