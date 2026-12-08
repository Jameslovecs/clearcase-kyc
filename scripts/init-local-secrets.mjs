import { randomBytes } from "node:crypto";
import { writeFileSync, existsSync } from "node:fs";
if (existsSync(".dev.vars")) {
  console.log("Existing .dev.vars preserved.");
} else {
  writeFileSync(
    ".dev.vars",
    `CLEARCASE_APP_SECRET=${randomBytes(32).toString("hex")}\nCLEARCASE_SCHEDULER_SECRET=${randomBytes(32).toString("hex")}\n`,
    { mode: 0o600, flag: "wx" },
  );
  console.log(
    "Created ignored local-only signing secrets. No external service is connected.",
  );
}
