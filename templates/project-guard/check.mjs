// The setup task's checks, run from the project folder:
//   node PACKAGE/templates/project-guard/check.mjs file       the installed guard is this package's copy, byte for byte
//   node PACKAGE/templates/project-guard/check.mjs settings   .claude/settings.json carries the guard (hook entry, deny rules, hooks on)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { settingsProblems } from "./director-guard.mjs";

const here = path.dirname(fileURLToPath(import.meta.url)), what = process.argv[2];
if (what === "file") {
  const mine = ".claude/hooks/director-guard.mjs";
  let a, b;
  try { a = fs.readFileSync(mine); } catch { console.error(`${mine} does not exist`); process.exit(1); }
  b = fs.readFileSync(path.join(here, "director-guard.mjs"));
  if (!a.equals(b)) { console.error(`${mine} differs from ${path.join(here, "director-guard.mjs")}: copy it again, unchanged`); process.exit(1); }
  console.log(`${mine} is the package's copy`);
} else if (what === "settings") {
  const file = ".claude/settings.json";
  let s;
  try { s = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { console.error(`${file}: ${e.message}`); process.exit(1); }
  const problems = settingsProblems(s);
  // The hook's command must name node by an absolute path that exists: an app started from the Dock may not have node on its PATH, and a
  // hook that cannot start blocks nothing.
  for (const e of s.hooks?.PreToolUse ?? []) for (const h of e?.hooks ?? []) {
    const c = String(h?.command ?? "");
    if (!c.includes(".claude/hooks/director-guard.mjs")) continue;
    const m = /^"([^"]+)"|^(\S+)/.exec(c.trim()), bin = m?.[1] ?? m?.[2] ?? "";
    if (!path.isAbsolute(bin)) problems.push(`the guard's hook command starts with "${bin}": name node by its absolute path (as the setup task gives it)`);
    else if (!fs.existsSync(bin)) problems.push(`the guard's hook command names ${bin}, which does not exist on this machine`);
  }
  for (const p of problems) console.error(`${file}: ${p}`);
  if (problems.length) process.exit(1);
  if (fs.existsSync(".claude/settings.local.json")) {
    let l = {}; try { l = JSON.parse(fs.readFileSync(".claude/settings.local.json", "utf8")); } catch {}
    if (l.disableAllHooks === true) { console.error(".claude/settings.local.json sets disableAllHooks: the guard would not run"); process.exit(1); }
  }
  console.log(`${file} carries the guard`);
} else { console.error("usage: check.mjs file|settings"); process.exit(2); }
