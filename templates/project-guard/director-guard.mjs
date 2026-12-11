// Project Director guard v1 — PreToolUse hook for Claude sessions. Installed by the plan's setup task, unchanged, from the Project
// Director package (templates/project-guard/). Do not edit it here: the setup task's check compares it with the package copy.
//
// It refuses, before they happen, the things CONSTRAINTS.md keeps for the owner:
//   1. reading, printing, copying or sending a secret file (.env, keys, credentials) through a shell command;
//   2. any Git command that changes Git or reaches a remote (only commands that look are allowed);
//   3. publishing, deploying, global installs, sudo, and other commands whose effect leaves the project;
//   4. writing outside the project folder and the temporary folders (file tools, and the shell's common forms);
//   5. switching this guard off or weakening it.
// It refuses and never asks: a question inside an unattended session would stop the work on the owner. The reason it gives tells the
// agent what to do instead.
//
// What it cannot see: it reads the command text. A script that opens files itself (`node -e`, `python`), or a command that reads a file
// without naming it (`grep -r x .`), is not seen. Git and protected files are also checked by ./director after each run; this hook stops
// the common forms before they happen. With deny rules in .claude/settings.json it is one of two layers, not the only one.
//
// Wired in .claude/settings.json: hooks.PreToolUse, matcher "Bash|Write|Edit|MultiEdit|NotebookEdit". No dependencies.

import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const MARK = "// Project Director guard";
const HOOK = "director-guard.mjs";
// The deny rules the setup task puts in .claude/settings.json. A settings edit that drops one is refused.
export const REQUIRED_DENY = [
  "Read(**/.env)", "Read(**/.env.local)", "Read(**/.env.*.local)", "Read(**/.env.development)", "Read(**/.env.production)",
  "Read(**/.env.staging)", "Read(**/.env.test)", "Read(**/.envrc)", "Read(**/secrets/**)", "Read(**/*.pem)", "Read(**/*.key)",
  "Read(**/*.p12)", "Read(**/*.pfx)", "Read(**/id_rsa)", "Read(**/id_ed25519)", "Read(**/id_ecdsa)", "Read(~/.ssh/**)",
  "Read(~/.aws/**)", "Read(~/.npmrc)", "Read(~/.netrc)", "Read(~/.config/gh/**)",
  "Edit(**/.env)", "Edit(**/.env.local)", "Edit(**/.env.*.local)", "Edit(**/.envrc)",
  "Bash(git commit *)", "Bash(git push *)", "Bash(sudo *)",
];
const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);

export function decide(data, env = process.env) {
  if (!data || typeof data !== "object") return null;
  const tool = data.tool_name;
  if (tool !== "Bash" && !WRITE_TOOLS.has(tool)) return null;
  const project = path.resolve(env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd());
  const ctx = { project, cwd: path.resolve(data.cwd || project), home: os.homedir(), temp: tempRoots(data, env) };
  return tool === "Bash" ? bash(String(data.tool_input?.command ?? ""), ctx) : fileTool(tool, data.tool_input ?? {}, ctx);
}

// ---------- the file tools ----------
function fileTool(tool, input, ctx) {
  const raw = input.file_path ?? input.notebook_path ?? input.path;
  if (typeof raw !== "string" || !raw) return null;
  const target = path.resolve(ctx.cwd, expand(raw, ctx));
  if (isSecret(target)) return `${target} is a secret file. Secret values are not read or written by agents; say in your report what the owner should set.`;
  const where = place(target, ctx);
  if (where === "outside") return `${target} is outside the project folder (${ctx.project}) and the temporary folder. Write only inside the project; scratch files go in the temporary folder.`;
  if (where === "project") {
    const rel = path.relative(ctx.project, target).split(path.sep).join("/");
    if (rel === ".claude/settings.local.json") return "a director project keeps its Claude settings in .claude/settings.json only; .claude/settings.local.json is not written by agents.";
    if (rel === ".claude/settings.json") return settingsEdit(tool, input, target);
    if (rel === `.claude/hooks/${HOOK}`) return guardEdit(tool, input, target);
  }
  return null;
}
function after(tool, input, target) {
  let text = "";
  try { text = fs.readFileSync(target, "utf8"); } catch { text = ""; }
  if (tool === "Write") return String(input.content ?? "");
  const edits = tool === "MultiEdit" ? (Array.isArray(input.edits) ? input.edits : []) : [input];
  for (const e of edits) {
    const from = String(e.old_string ?? ""), to = String(e.new_string ?? "");
    if (!from) { text = to + text; continue; }
    text = e.replace_all ? text.split(from).join(to) : text.replace(from, () => to);
  }
  return text;
}
function settingsEdit(tool, input, target) {
  if (tool === "NotebookEdit") return ".claude/settings.json is not a notebook.";
  let s;
  try { s = JSON.parse(after(tool, input, target)); } catch { return ".claude/settings.json would not be valid JSON after this change."; }
  const missing = settingsProblems(s);
  return missing.length ? `this change to .claude/settings.json would weaken the project's guard: ${missing.join("; ")}. Keep the guard's hook entry and deny rules; add your own entries beside them.` : null;
}
export function settingsProblems(s) {
  const out = [];
  if (!s || typeof s !== "object" || Array.isArray(s)) return ["it is not a JSON object"];
  if (s.disableAllHooks === true) out.push("disableAllHooks is true");
  const deny = Array.isArray(s.permissions?.deny) ? s.permissions.deny : [];
  const gone = REQUIRED_DENY.filter((r) => !deny.includes(r));
  if (gone.length) out.push(`deny rules missing: ${gone.slice(0, 6).join(", ")}${gone.length > 6 ? ", …" : ""}`);
  const entries = Array.isArray(s.hooks?.PreToolUse) ? s.hooks.PreToolUse : [];
  const covers = (m, t) => { if (m === undefined || m === "" || m === "*") return true; try { return new RegExp(`^(?:${m})$`).test(t); } catch { return false; } };
  const wired = entries.some((e) => (e?.matcher === undefined || typeof e.matcher === "string") && ["Bash", "Write", "Edit", "MultiEdit", "NotebookEdit"].every((t) => covers(e?.matcher, t))
    && Array.isArray(e.hooks) && e.hooks.some((h) => h?.type === "command" && String(h.command ?? "").includes(`.claude/hooks/${HOOK}`)));
  if (!wired) out.push(`no PreToolUse entry runs .claude/hooks/${HOOK} for Bash|Write|Edit|MultiEdit|NotebookEdit`);
  return out;
}
function guardEdit(tool, input, target) {
  const text = after(tool, input, target);
  return text.startsWith(MARK) && text.includes("PreToolUse") ? null : `.claude/hooks/${HOOK} is the project's guard and comes unchanged from the Project Director package; only its setup task replaces it, with the package's copy.`;
}

// ---------- the shell ----------
export function heredocs(command) {
  const lines = command.split("\n"), out = [];
  for (let i = 0; i < lines.length; i++) {
    out.push(lines[i]);
    const open = [...lines[i].matchAll(/<<-?\s*(['"]?)([\w.-]+)\1/g)];
    for (const m of open) {
      const quoted = !!m[1], end = m[2], body = [];
      for (i++; i < lines.length && lines[i].replace(/^\t+/, "") !== end; i++) body.push(lines[i]);
      if (!quoted) for (const b of body) for (const x of b.matchAll(/\$\(([^()]*)\)|`([^`]*)`/g)) out.push(x[1] ?? x[2]);
    }
  }
  return out.join("\n");
}
function bash(command, ctx) {
  if (/\bdisableAllHooks\b/.test(command)) return "this command mentions disableAllHooks; the project's guard is not switched off by agents.";
  command = heredocs(command);
  let cwd = ctx.cwd;
  for (const seg of segments(command)) {
    const words = tokenize(seg.text);
    if (!words.length) continue;
    const prog = path.basename(words[0]);
    const why = secrets(seg.text, prog, words) ?? git(prog, words) ?? leaves(prog, words) ?? writes(prog, words, { ...ctx, cwd });
    if (why) return why;
    if (prog === "cd" || prog === "pushd") { const to = words.find((w, i) => i > 0 && !w.startsWith("-")); cwd = to ? path.resolve(cwd, expand(to, ctx)) : ctx.home; }
  }
  return null;
}

// 1. Secrets. Matched as paths in the command text, so that `grep -rn credentials src` or `o.key` in code is not taken for a secret.
const B = String.raw`(?:^|[\s'"=(:<,/])`, E = String.raw`(?=$|[\s'";|&)>,])`;
const SECRET = [
  new RegExp(`${B}\\.env(?:\\.(?!example\\b|sample\\b|template\\b|dist\\b|defaults\\b)[\\w.-]+)?${E}`),
  new RegExp(`${B}\\.envrc${E}`),
  new RegExp(`${B}id_(?:rsa|dsa|ecdsa|ed25519)${E}`),
  new RegExp(String.raw`[\w-]\.(?:pem|key|p12|pfx|jks|keystore)(?=$|[\s'";|&>])`),
  new RegExp(`${B}credentials\\.json${E}`),
  /\.aws\/credentials\b/,
  new RegExp(`${B}\\.(?:npmrc|netrc|pgpass)${E}`),
  new RegExp(String.raw`(?:^|[\s'"=(:<,])(?:\./)?secrets/`),
  /(?:^|[\s'"=(:<~/])\.ssh\//,
  /\.config\/gh\//,
];
// Commands that only name a file and print literal text or metadata, never its content: safe when nothing is substituted or redirected in.
const NAME_ONLY = new Set(["ls", "test", "[", "stat", "echo", "printf"]);
function isSecret(p) { return SECRET.some((r) => r.test(" " + p)); }
function secrets(text, prog, words) {
  if (prog === "security" && words.some((w) => /^(find|dump)-/.test(w))) return "reading the keychain is reading secrets; ask the owner to set what is needed in the environment.";
  let probe = text;
  if (["grep", "egrep", "fgrep", "rg"].includes(prog) && !words.some((w) => /^(-e|-f|--regexp|--file)(=|$)/.test(w))) {
    const i = words.findIndex((w, k) => k > 0 && !w.startsWith("-"));
    if (i > 0) probe = words.filter((_, k) => k !== i).join(" ");          // the pattern is not a file
  }
  if (!SECRET.some((r) => r.test(probe))) return null;
  const quiet = !/\$\(|`|<(?!<)/.test(text);
  if (quiet && (NAME_ONLY.has(prog) || (prog === "git" && /^(check-ignore|ls-files)$/.test(sub(words))))) return null;
  return `this command touches a secret file (${text.trim().slice(0, 80)}). Secret values are not read, printed, copied or sent by agents. If the work needs one, say so in your report: the owner sets it.`;
}

// 2. Git: only commands that look. Everything else changes Git or reaches a remote, and that is the owner's.
const LOOK = new Set(["status", "diff", "log", "show", "ls-files", "ls-tree", "ls-remote", "blame", "annotate", "rev-parse", "rev-list", "grep",
  "cat-file", "describe", "shortlog", "check-ignore", "check-attr", "show-ref", "for-each-ref", "merge-base", "name-rev", "whatchanged",
  "var", "help", "version", "count-objects", "diff-tree", "diff-files", "diff-index", "cherry", "range-diff", "show-branch", "verify-commit",
  "verify-tag", "fsck"]);
const LIST_FLAGS = /^(-a|--all|-r|--remotes|-l|--list|-v|-vv|--verbose|--show-current|-i|--ignore-case|--no-color|--no-column|--(contains|no-contains|merged|no-merged|points-at|sort|format|color|column|abbrev)(=.*)?)$/;
function sub(words) {
  let i = 1;
  for (; i < words.length; i++) {
    const w = words[i];
    if (w === "-C" || w === "-c" || w === "--git-dir" || w === "--work-tree" || w === "--namespace") { i++; continue; }
    if (w.startsWith("-")) continue;
    break;
  }
  return words[i] ?? "";
}
function git(prog, words) {
  if (prog !== "git") return null;
  for (let i = 1; i < words.length; i++) {
    if (words[i] === "-c" && /^(alias\.|core\.(hooksPath|sshCommand|editor|pager|fsmonitor)|credential\.)/i.test(words[i + 1] ?? "")) return `git -c ${words[i + 1]} is not used by agents here.`;
    if (!words[i].startsWith("-")) break;
    if (words[i] === "-C" || words[i] === "-c" || words[i] === "--git-dir" || words[i] === "--work-tree" || words[i] === "--namespace") i++;
  }
  const s = sub(words);
  if (!s || /^(--version|--help|-v|-h)$/.test(s) || LOOK.has(s)) return null;
  const rest = words.slice(words.indexOf(s) + 1), flags = rest.filter((w) => w.startsWith("-")), pos = rest.filter((w) => !w.startsWith("-"));
  const ok =
    (s === "branch" && rest.every((w) => LIST_FLAGS.test(w) || !w.startsWith("-")) && (pos.length === 0 || flags.some((f) => /^(-l|--list|--contains|--no-contains|--merged|--no-merged|--points-at)/.test(f)))) ||
    (s === "tag" && (rest.length === 0 || flags.some((f) => /^(-l|--list|--contains|--no-contains|--merged|--no-merged|--points-at)/.test(f)))) ||
    (s === "remote" && (pos.length === 0 && flags.every((f) => /^(-v|--verbose)$/.test(f)) || ["show", "get-url"].includes(pos[0]))) ||
    (s === "config" && (flags.some((f) => /^(--get|--get-all|--get-regexp|--get-urlmatch|-l|--list)$/.test(f)) || ["get", "list"].includes(pos[0]) ||
      (pos.length <= 1 && !flags.some((f) => /^(--add|--unset|--unset-all|--replace-all|--rename-section|--remove-section|-e|--edit)$/.test(f))))) ||
    (["stash", "notes"].includes(s) && ["list", "show"].includes(pos[0])) ||
    (s === "worktree" && pos[0] === "list") ||
    (s === "reflog" && (pos.length === 0 || pos[0] === "show")) ||
    (s === "submodule" && ["status", "summary"].includes(pos[0])) ||
    (s === "apply" && !flags.some((f) => /^(--index|--cached|-3|--3way)$/.test(f))) ||
    (s === "restore" && !flags.some((f) => /^(-S|--staged)$/.test(f)));
  return ok ? null : `\`git ${s}\` changes Git or reaches a remote. Git changes are the owner's in this project: nothing is staged, committed, switched, fetched or pushed by agents. Use git status, git diff and git log to look, and leave your changes in the working tree.`;
}

// 3. Effects that leave the project.
function leaves(prog, words) {
  const a = words.slice(1), has = (...x) => a.some((w) => x.includes(w)), first = a.find((w) => !w.startsWith("-")) ?? "";
  const say = (what) => `${what} leaves the project, and that is the owner's to do. Say in your report what should be done.`;
  if (["sudo", "su", "doas"].includes(prog)) return say(`${prog}`);
  if (["npm", "pnpm", "yarn", "bun", "npx"].includes(prog)) {
    if (["publish", "unpublish", "deprecate", "dist-tag", "owner", "adduser", "login", "logout", "token", "access", "team"].includes(first)) return say(`${prog} ${first}`);
    if (has("-g", "--global", "--location=global") || (prog === "yarn" && first === "global")) return say(`a global install (${prog} ${a.join(" ").slice(0, 40)})`);
  }
  if (prog === "cargo" && ["publish", "yank", "login", "owner", "install"].includes(first)) return say(`cargo ${first}`);
  if ((prog === "twine" && first === "upload") || (prog === "gem" && first === "push") || (["poetry", "uv", "hatch", "flit"].includes(prog) && first === "publish")) return say(`${prog} ${first}`);
  if ((prog === "pip" || prog === "pip3") && has("--user", "--break-system-packages")) return say(`${prog} install outside the project`);
  if (prog === "brew" && ["install", "uninstall", "upgrade", "tap", "services"].includes(first)) return say(`brew ${first}`);
  if (prog === "docker" && ["push", "login"].includes(first)) return say(`docker ${first}`);
  if (["gh", "glab"].includes(prog) && !(first === "" || first === "version" || first === "help" || (first === "auth" && a.includes("status")) || has("--version", "--help"))) return say(`${prog} ${first}`);
  if (["vercel", "netlify", "firebase", "fly", "flyctl", "wrangler", "heroku", "railway", "surge", "aws", "gcloud", "az", "kubectl", "helm", "doctl", "ssh", "scp", "sftp"].includes(prog)) return say(prog);
  if (prog === "terraform" && ["apply", "destroy", "import", "state", "taint"].includes(first)) return say(`terraform ${first}`);
  if (prog === "rsync" && a.some((w) => /^[\w.-]+@?[\w.-]*:[^/]?/.test(w) && !w.startsWith("-"))) return say("rsync to another machine");
  if (prog === "crontab" && !has("-l")) return say("changing the crontab (a system scheduler)");
  if (prog === "launchctl" && ["load", "bootstrap", "submit", "enable", "kickstart"].includes(first)) return say(`launchctl ${first} (a system scheduler)`);
  if (prog === "systemctl" && ["enable", "start", "restart", "daemon-reload", "edit"].includes(first)) return say(`systemctl ${first}`);
  if (["curl", "wget"].includes(prog)) {
    const send = /^(-T|--upload-file|-d|--data(-\w+)?|-F|--form(-string)?|--json|--post-data|--post-file|--body-data|--body-file)(=.*)?$/;
    const method = (w, next) => { const m = /^(?:-X|--request=?|--method=?)(.*)$/.exec(w); if (!m) return false; return /^(POST|PUT|PATCH|DELETE)$/i.test(m[1] || next || ""); };
    if (a.some((w, i) => send.test(w) || /^-[dFT]\S/.test(w) || method(w, a[i + 1]))) return say(`sending data with ${prog}`);
  }
  return null;
}

// 4. Writes outside the project and the temporary folders, in the shell's common forms.
function writes(prog, words, ctx) {
  const targets = [], a = words.slice(1), pos = a.filter((w) => !w.startsWith("-"));
  for (let i = 0; i < words.length; i++) {                                   // > file, >> file, 2> file, &> file, >|file
    const m = /^(?:\d*|&)>>?\|?(.*)$/.exec(words[i]);
    if (!m) continue;
    const t = m[1] || words[i + 1];
    if (t && !t.startsWith("&")) targets.push(t);
  }
  const optValue = (names) => { for (let i = 0; i < a.length; i++) { for (const n of names) { if (a[i] === n) return a[i + 1]; if (n.startsWith("--") && a[i].startsWith(n + "=")) return a[i].slice(n.length + 1); } } return undefined; };
  if (prog === "tee") targets.push(...pos);
  if (["cp", "mv", "install", "ln", "rsync"].includes(prog)) { const t = optValue(["-t", "--target-directory"]); if (t) targets.push(t); else if (pos.length > 1) targets.push(pos.at(-1)); }
  if (["touch", "mkdir", "rm", "rmdir", "unlink", "truncate", "shred", "mkfifo"].includes(prog)) targets.push(...pos.filter((w) => !/^[0-9]+[kKmMgG]?$/.test(w) || prog !== "truncate"));
  if (["chmod", "chown", "chgrp"].includes(prog)) targets.push(...pos.slice(1));
  if ((prog === "sed" || prog === "perl") && a.some((w) => /^(-i|--in-place)/.test(w) || /^-[a-zA-Z]*i/.test(w) && prog === "perl")) {
    const script = prog === "sed" && !a.some((w) => /^(-e|-f|--expression|--file)/.test(w)) ? 1 : 0;
    targets.push(...pos.slice(script));
  }
  if (prog === "dd") for (const w of a) if (w.startsWith("of=")) targets.push(w.slice(3));
  if (prog === "curl") { const o = optValue(["-o", "--output"]); if (o) targets.push(o); }
  if (prog === "wget") { const o = optValue(["-O", "--output-document"]); if (o && o !== "-") targets.push(o); const p = optValue(["-P", "--directory-prefix"]); if (p) targets.push(p); }
  if (prog === "tar" && (a.some((w) => /^(-[a-zA-Z]*x[a-zA-Z]*|--extract|--get)$/.test(w)) || /^[a-wyz]*x[a-zA-Z]*$/.test(a[0] ?? ""))) { const c = optValue(["-C", "--directory"]); if (c) targets.push(c); }
  if (prog === "unzip") { const d = optValue(["-d"]); if (d) targets.push(d); }
  for (const quoted of targets) {
    const raw = quoted.replace(/^(['"])(.*)\1$/, "$2").replace(/^["']|["']$/g, "");
    if (/^\/dev\/(null|stdout|stderr|tty|fd\/\d+)$/.test(raw)) continue;
    const e = expand(raw, ctx);
    if (/\$/.test(e)) continue;                                              // a value only the shell knows: not judged here
    const target = path.resolve(ctx.cwd, e), where = place(target, ctx);
    if (isSecret(target)) return `${prog} writes ${target}, a secret file. Secret values are not written by agents; say in your report what the owner should set.`;
    if (prog === "rm" || prog === "rmdir") { if (target === ctx.project || ctx.project.startsWith(target + path.sep)) return `this would delete the project folder itself (${target}).`; }
    if (where === "outside") return `${prog} writes ${target}, which is outside the project folder (${ctx.project}) and the temporary folder. Write only inside the project; scratch files go in the temporary folder.`;
    if (where === "project") {
      const rel = path.relative(ctx.project, target).split(path.sep).join("/");
      if (rel === ".claude" || rel.startsWith(".claude/hooks") || /^\.claude\/settings(\.local)?\.json$/.test(rel)) return `${rel} holds the project's guard; it is not changed from the shell. Its setup task changes it with the file tools.`;
    }
  }
  return null;
}

// ---------- helpers ----------
function tempRoots(data, env) {
  const r = [os.tmpdir(), env.TMPDIR, "/tmp", "/private/tmp", "/var/folders", "/private/var/folders", data.scratchpad_dir, path.join(os.homedir(), ".claude", "plans")];
  return [...new Set(r.filter(Boolean).flatMap((p) => forms(path.resolve(p))))];
}
// A path and, where it exists or has an existing parent, its real path: /tmp is /private/tmp on macOS, and a project may be reached
// through a link (/Volumes/...).
function forms(p) {
  const out = [p];
  let head = p, tail = "";
  for (let i = 0; i < 64; i++) {
    try { out.push(path.join(fs.realpathSync(head), tail)); break; } catch {}
    const up = path.dirname(head); if (up === head) break;
    tail = path.join(path.basename(head), tail); head = up;
  }
  return [...new Set(out)];
}
function under(p, roots) { return roots.some((r) => p === r || p.startsWith(r.endsWith(path.sep) ? r : r + path.sep)); }
function place(target, ctx) {
  const t = forms(target), proj = forms(ctx.project);
  if (t.some((x) => under(x, proj))) return "project";
  if (t.some((x) => under(x, ctx.temp))) return "temp";
  return "outside";
}
function expand(w, ctx) {
  return w.replace(/^~(?=$|\/)/, ctx.home).replace(/\$\{?HOME\}?/g, ctx.home).replace(/\$\{?PWD\}?/g, ctx.cwd)
    .replace(/\$\{?TMPDIR\}?/g, process.env.TMPDIR || os.tmpdir()).replace(/\$\{?CLAUDE_PROJECT_DIR\}?/g, ctx.project);
}
// Split a shell line into simple commands on ; && || | & and newlines, quotes respected; $( … ) and ` … ` bodies are commands too.
export function segments(cmd) {
  const out = []; let cur = "", q = null;
  const push = () => { out.push(cur); cur = ""; };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) { cur += c; if (c === "\\" && q === '"') { cur += cmd[++i] ?? ""; continue; } if (c === q) q = null; continue; }
    if (c === "\\") { cur += c + (cmd[++i] ?? ""); continue; }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if (c === "#" && (cur === "" || /\s$/.test(cur))) { while (i < cmd.length && cmd[i] !== "\n") i++; push(); continue; }
    if (c === ";" || c === "\n" || c === "|" || c === "&" && cmd[i - 1] !== ">" && cmd[i + 1] !== ">") { push(); if (cmd[i + 1] === c) i++; continue; }
    cur += c;
  }
  push();
  const inner = [];
  for (const s of [cmd]) { for (const m of s.matchAll(/\$\(([^()]*)\)|`([^`]*)`/g)) inner.push(m[1] ?? m[2]); }
  return [...out, ...inner.flatMap((x) => segments(x).map((s) => s.text))].map((s) => ({
    text: s.trim().replace(/^\(+|\)+$/g, "").replace(/^((\w+=\S*\s+)|(command|exec|nohup|time|xargs|env|nice|timeout\s+\S+|then|do|else|if|while|until|!)\s+)+/, ""),
  }));
}
export function tokenize(s) {
  return (s.match(/"(?:[^"\\]|\\.)*"|'[^']*'|\S+/g) ?? []).map((w) => w.replace(/^"((?:[^"\\]|\\.)*)"$/, "$1").replace(/^'([^']*)'$/, "$1"));
}
function readStdin() {
  return new Promise((resolve) => { let s = ""; process.stdin.setEncoding("utf8"); process.stdin.on("data", (d) => (s += d)); process.stdin.on("end", () => resolve(s)); });
}

// Run as the hook (not when imported by the self-test).
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  const input = await readStdin();
  let data = null;
  try { data = JSON.parse(input); } catch { process.exit(0); }                 // not a hook call: no decision
  let why;
  try { why = decide(data); } catch (e) { why = `the guard could not check this call (${String(e?.message ?? e).slice(0, 120)}); write it as simpler commands.`; }
  if (why) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `Blocked by the project guard (.claude/hooks/${HOOK}): ${why}` } }));
  process.exit(0);
}
