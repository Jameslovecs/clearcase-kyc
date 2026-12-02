/** Uses Wrangler's local-only migration ledger. Never contacts a remote database. */
import { spawnSync } from "node:child_process";
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
const args = [
  "--import",
  "./scripts/sites-env.mjs",
  "./node_modules/wrangler/bin/wrangler.js",
  "d1",
  "execute",
  "DB",
  "--local",
  "--config",
  "dist/server/wrangler.json",
  "--persist-to",
  process.env.CLEARCASE_LOCAL_STATE || ".wrangler/state",
];
function run(extra) {
  const p = spawnSync(process.execPath, [...args, ...extra], {
    encoding: "utf8",
  });
  if (p.status !== 0) {
    process.stderr.write(p.stderr || p.stdout);
    process.exit(p.status || 1);
  }
  return p.stdout;
}
run([
  "--command",
  "CREATE TABLE IF NOT EXISTS clearcase_local_migrations (name TEXT PRIMARY KEY)",
]);
const applied = JSON.parse(
  run(["--command", "SELECT name FROM clearcase_local_migrations", "--json"]),
)[0].results.map((r) => r.name);
await mkdir(".sites-runtime", { recursive: true });
for (const file of (await readdir("drizzle"))
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  if (applied.includes(file)) continue;
  const sql = await readFile("drizzle/" + file, "utf8");
  const temporary = ".sites-runtime/local-migration.sql";
  await writeFile(
    temporary,
    sql +
      `\n;INSERT INTO clearcase_local_migrations (name) VALUES ('${file.replaceAll("'", "''")}');\n`,
  );
  run(["--file", temporary]);
  console.log("Applied locally: " + file);
}
console.log("Local database is ready.");
