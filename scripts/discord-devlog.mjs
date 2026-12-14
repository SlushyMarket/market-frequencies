// Turns a GitHub push event into a Discord embed for #dev-log.
// Same notifier as the SlushyMarkets website repo, so both repos post the same way.
// Run by .github/workflows/discord-devlog.yml; locally:
//   node scripts/discord-devlog.mjs <event.json> --dry-run   (prints the payload, sends nothing)
// The commit stats come from git in the checked out repository.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ZERO = /^0+$/;
const WEBHOOK_RE = /^https:\/\/(?:discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\/\d+\/[\w-]+$/;
const MAX_COMMITS = 8;
const MAX_FILES = 6;

export const TYPE_ICONS = { feat: "✨", fix: "🐛", docs: "📝", refactor: "♻️", test: "🧪", chore: "🔧", perf: "⚡", style: "🎨", ci: "🤖", build: "📦", merge: "🔀" };

/** Commit kind from a conventional prefix ("fix: ...") or the first word ("Add ...", "Fix ..."). */
export function commitKind(title) {
  const t = title.trim();
  if (/^merge (pull request|branch)/i.test(t)) return "merge";
  const conventional = t.match(/^(\w+)(\(.+\))?!?:/);
  if (conventional && TYPE_ICONS[conventional[1].toLowerCase()]) return conventional[1].toLowerCase();
  const word = t.split(/\s+/)[0]?.toLowerCase() ?? "";
  if (["add", "create", "build", "implement", "introduce", "support"].includes(word)) return "feat";
  if (["fix", "correct", "repair", "resolve", "prevent"].includes(word)) return "fix";
  if (["document", "docs", "readme"].includes(word)) return "docs";
  if (["refactor", "rename", "move", "simplify", "clean"].includes(word)) return "refactor";
  if (["test", "tests"].includes(word)) return "test";
  if (["upgrade", "bump", "update"].includes(word) && /next|deps|dependenc|package/i.test(t)) return "build";
  return "chore";
}

/** Top level area of a changed file, for the "Areas" field. */
export function area(file) {
  const parts = file.split("/");
  if (parts[0] === "src" && parts.length > 2) {
    if (parts[1] === "app") return `app/${parts[2]}`.replace(/\.tsx?$/, "");
    if (parts[1] === "lib" || parts[1] === "components") return `${parts[1]}/${parts[2]}`.replace(/\.tsx?$/, "");
    return parts[1];
  }
  // Market Frequencies keeps most of the app in single files at the top level, so name the file itself.
  return parts.length > 1 ? parts[0] : file.replace(/\.[^.]+$/, "") || "root";
}

export function parseNumstat(text) {
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [add, del, ...rest] = line.split("\t");
      const file = rest.join("\t");
      return { file, added: add === "-" ? 0 : Number(add), removed: del === "-" ? 0 : Number(del), binary: add === "-" };
    });
}

function git(args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
}

export function commitStats(sha, run = git) {
  try {
    return parseNumstat(run(["show", "--numstat", "--format=", "--no-renames", sha]));
  } catch {
    return [];
  }
}

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const strip = (s) => s.replace(/@(everyone|here)/g, "@\u200b$1");

/** Body lines worth showing: drop attribution trailers and blank lines. */
export function commitBody(message) {
  return message
    .split("\n")
    .slice(1)
    .filter((l) => l.trim() && !/^(Co-Authored-By|Claude-Session|Signed-off-by):/i.test(l.trim()))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Net change of the whole push. A range diff, so a merge commit and its branch commits are not counted twice. */
export function rangeStats(before, after, run = git) {
  if (!before || !after || ZERO.test(before)) return null;
  try {
    return parseNumstat(run(["diff", "--numstat", "--no-renames", before, after]));
  } catch {
    return null;
  }
}

export function buildPayload(event, statsFor = commitStats, rangeFor = rangeStats) {
  const repo = event.repository?.full_name ?? "repo";
  const repoUrl = event.repository?.html_url ?? "";
  const branch = (event.ref ?? "").replace(/^refs\/heads\//, "");
  const isMain = branch === (event.repository?.default_branch ?? "main");
  const pusher = event.pusher?.name ?? event.sender?.login ?? "someone";
  const commits = (event.commits ?? []).filter((c) => c.distinct !== false);
  const deleted = event.deleted === true;
  const created = event.created === true || ZERO.test(event.before ?? "");

  if (deleted) {
    return { username: "SlushyMarkets Dev Log", allowed_mentions: { parse: [] }, embeds: [{ title: `🗑️ [${repo}] branch ${branch} deleted`, color: 0x8b93b5, description: `by \`${pusher}\``, timestamp: new Date().toISOString() }] };
  }

  let added = 0;
  let removed = 0;
  const files = new Map();
  const lines = [];
  for (const c of commits.slice(0, MAX_COMMITS)) {
    const stats = statsFor(c.id);
    const a = stats.reduce((s, f) => s + f.added, 0);
    const r = stats.reduce((s, f) => s + f.removed, 0);
    added += a;
    removed += r;
    for (const f of stats) {
      const prev = files.get(f.file);
      files.set(f.file, prev ? { ...f, added: prev.added + f.added, removed: prev.removed + f.removed } : f);
    }
    const title = c.message.split("\n")[0];
    const kind = commitKind(title);
    const body = commitBody(c.message);
    const top = [...stats].sort((x, y) => y.added + y.removed - (x.added + x.removed)).slice(0, MAX_FILES);
    lines.push(
      [
        `${TYPE_ICONS[kind]} [\`${c.id.slice(0, 7)}\`](${c.url}) **${strip(clip(title, 90))}**`,
        `\u2003\`${kind}\` · ${c.author?.username ?? c.author?.name ?? "unknown"} · \`+${a} -${r}\` · ${plural(stats.length, "file")}`,
        body ? `\u2003> ${strip(clip(body, 220))}` : "",
        top.length ? "```diff\n" + top.map((f) => `${f.binary ? "*" : "+"} ${clip(f.file, 60)} (+${f.added} -${f.removed})`).join("\n") + (stats.length > top.length ? `\n... ${stats.length - top.length} more` : "") + "\n```" : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }
  if (commits.length > MAX_COMMITS) lines.push(`_...and ${commits.length - MAX_COMMITS} more commits_`);

  const range = rangeFor(event.before, event.after);
  if (range) {
    files.clear();
    for (const f of range) files.set(f.file, f);
    added = range.reduce((s, f) => s + f.added, 0);
    removed = range.reduce((s, f) => s + f.removed, 0);
  }
  const areas = new Map();
  for (const f of files.values()) areas.set(area(f.file), (areas.get(area(f.file)) ?? 0) + 1);
  const areaText = [...areas.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `\`${k}\` ×${n}`).join(" ") || "none";
  const pr = commits.map((c) => c.message.match(/^Merge pull request #(\d+)/)?.[1]).find(Boolean);

  const description = clip(lines.join("\n\n") || "_No new commits (force push or tag)._", 3900);
  return {
    username: "SlushyMarkets Dev Log",
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: clip(`${created ? "🌱 new branch" : isMain ? "🚀" : "🔨"} [${repo}:${branch}] ${plural(commits.length, "new commit")}`, 256),
        url: event.compare || `${repoUrl}/commits/${branch}`,
        color: isMain ? 0x44d9a4 : created ? 0xffd166 : 0x7dd3fc,
        description,
        fields: [
          { name: "Branch", value: `\`${branch}\`${isMain ? " (production)" : ""}`, inline: true },
          { name: "Pushed by", value: `\`${pusher}\``, inline: true },
          { name: "Diff", value: `\`+${added} -${removed}\` in ${plural(files.size, "file")}`, inline: true },
          { name: "Areas", value: clip(areaText, 1024), inline: false },
          ...(pr ? [{ name: "Pull request", value: `[#${pr}](${repoUrl}/pull/${pr})`, inline: true }] : []),
          ...(isMain ? [{ name: "Deploy", value: "Vercel builds production from this push", inline: true }] : []),
        ],
        footer: { text: `${repo} · ${event.after?.slice(0, 7) ?? ""}` },
        timestamp: event.head_commit?.timestamp ?? new Date().toISOString(),
      },
    ],
  };
}

async function main() {
  const eventPath = process.argv[2];
  if (!eventPath) {
    console.error("Usage: node scripts/discord-devlog.mjs <event.json> [--dry-run]");
    process.exit(1);
  }
  const event = JSON.parse(fs.readFileSync(eventPath, "utf8"));
  const payload = buildPayload(event);
  if (process.argv.includes("--dry-run")) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }
  const url = process.env.DISCORD_DEVLOG_WEBHOOK_URL?.trim();
  if (!url) {
    console.log("DISCORD_DEVLOG_WEBHOOK_URL is not set. Skipping.");
    return;
  }
  if (!WEBHOOK_RE.test(url)) {
    console.error("DISCORD_DEVLOG_WEBHOOK_URL is not a Discord webhook URL.");
    process.exit(1);
  }
  const response = await fetch(`${url}?wait=true`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  if (!response.ok) {
    console.error(`Discord answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
    process.exit(1);
  }
  console.log(`Posted ${event.commits?.length ?? 0} commits to #dev-log.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
