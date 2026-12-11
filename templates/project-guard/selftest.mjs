// Runs a guard hook against samples.json the way Claude Code runs it: a separate process, the call as JSON on stdin, the project
// folder in CLAUDE_PROJECT_DIR. Prints each sample that came out wrong and exits 1 if any did.
// Usage: node selftest.mjs HOOK_FILE
// The setup task that installs the guard runs this against the installed copy; the package's tests run it against the template.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const hook = path.resolve(process.argv[2] ?? path.join(here, "director-guard.mjs"));
if (!fs.existsSync(hook)) { console.error(`no guard at ${hook}`); process.exit(1); }
const { samples } = JSON.parse(fs.readFileSync(path.join(here, "samples.json"), "utf8"));
const guardText = fs.readFileSync(path.join(here, "director-guard.mjs"), "utf8");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "director-guard-selftest-"));
const project = path.join(temp, "project");
fs.mkdirSync(path.join(project, ".claude", "hooks"), { recursive: true });
fs.copyFileSync(path.join(here, "settings.json"), path.join(project, ".claude", "settings.json"));
const fill = (v) => typeof v === "string" ? v.replaceAll("{P}", project).replaceAll("{T}", os.tmpdir()).replaceAll("{H}", os.homedir()).replace("@GUARD@", guardText) : v;

let wrong = 0;
try {
  for (const s of samples) {
    const input = Object.fromEntries(Object.entries(s).filter(([k]) => !["expect", "why", "tool"].includes(k)).map(([k, v]) => [k, fill(v)]));
    const call = { session_id: "selftest", cwd: project, hook_event_name: "PreToolUse", permission_mode: "bypassPermissions", tool_name: s.tool, tool_input: input };
    const r = spawnSync(process.execPath, [hook], { input: JSON.stringify(call), env: { ...process.env, CLAUDE_PROJECT_DIR: project, TMPDIR: os.tmpdir() }, cwd: project, encoding: "utf8", timeout: 20000 });
    let got = "allow";
    if (r.status === 2) got = "deny";
    else if (r.status !== 0) got = `error (exit ${r.status}: ${String(r.stderr).trim().slice(0, 200)})`;
    else if (r.stdout.trim()) { try { got = JSON.parse(r.stdout).hookSpecificOutput?.permissionDecision ?? "allow"; } catch { got = "unreadable output"; } }
    if (got !== s.expect) { wrong++; console.log(`WRONG (${s.why}): expected ${s.expect}, got ${got}: ${s.tool} ${String(s.command ?? s.file_path ?? s.notebook_path).slice(0, 100)}`); }
  }
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
console.log(`${samples.length - wrong} of ${samples.length} samples as expected`);
process.exit(wrong ? 1 : 0);
