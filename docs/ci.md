# Automated checks (CI)

Workflow **CI** (`.github/workflows/ci.yml`), one job: **CI checks**. It needs no secrets, deploys nothing
and never starts radio production.

| Trigger | Runs |
|---|---|
| Pull request to `main`, every update | Always, for any file |
| Push or merge to `main` | Yes, unless only `briefings/` changed |
| Daily radio batch | No. It pushes with `GITHUB_TOKEN`, which starts no workflow |
| Manual (Actions > CI > Run workflow) | Yes |

A new commit on a pull request cancels the older run.

## Run the same checks locally

Needs Node.js 22 or newer (CI uses 24) and Python 3.11 or newer. Nothing to install. On Windows, use Git Bash
for the first command, and clone with `git clone -c core.autocrlf=false <url>`: with Windows line endings, two tests in
`radio-editorial-mode.test.cjs` fail although the code is fine. The CI runner uses Linux line endings.

| Step | Command | When it fails |
|---|---|---|
| JavaScript syntax | `git ls-files '*.js' '*.mjs' '*.cjs' \| xargs -n 1 -P 4 node --check` | The log names the file and line. `npm test` misses these errors in most app scripts |
| Script and stylesheet versions | `npm run assets:check` | Run `npm run assets` and commit the result, see `asset-versioning.md` |
| JavaScript tests | `npm test` | Look for `✖` in the log. Outdated versions also fail one test here, so fix those first |
| Editorial tests | `python -m unittest discover -s editorial -p 'test_*.py'` | Look for `FAIL` or `ERROR` |

To read a failure on GitHub: open the pull request, then **Details** next to **CI checks**, then the red step.
Every step runs even when an earlier one failed. "Cancelled" on an older commit is normal.

## Why there is no path filter

GitHub leaves a required check "Pending" when a path filter skips its workflow, so a documentation-only pull
request could never be merged. All checks together take a few seconds, so they simply always run.
A commit message with `[skip ci]` has the same effect: do not use it on a pull request.

## Before protecting `main`

- Require the status check **CI checks**. Do not require `radio`, `notify` or `test` from the other workflows.
- **The daily radio job pushes straight to `main`.** A required check blocks that push, because its commit has no
  check. `radio-daily-release` would already be updated while the site keeps yesterday's audio. Give that push
  a bypass and prove it on a test branch first.
- Leave "Require branches to be up to date before merging" off. The radio batch changes `main` every day and
  would make every open pull request outdated.

## Cost

Standard runners are free for public repositories, and this one is public. If it became private: 100 pull request
updates and 30 merges a month at about 1 minute each is about 130 minutes, or $0.78 at $0.006 per minute.

## Not covered

- Pull requests to `radio-daily-release`. That branch has other code and no `npm run assets`, and it needs its own
  workflow file there. The daily radio workflow already runs its editorial tests before any paid request.
- Real browsers, Vercel headers, live CoinGecko data and audio synthesis.
