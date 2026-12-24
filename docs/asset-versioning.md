# Script versions and browser caching

Browsers keep `qa91-parent.js` and `qa89-radar-core.js` for a year without asking again. That is fast,
but only safe when a changed file gets a new address. So the pages load them with a version taken from
their content, for example `/qa91-parent.js?v=4d2955f841e0`. The file names stay the same.

- Content changes: new version, every visitor downloads the new file once.
- Content stays the same: same version, nothing is downloaded again.
- Visitors with the old unversioned copy: the new page asks for a different address, so that copy is
  never used again.

`vercel.json` allows the one-year cache only for the current version (`has` with `v`). Any other
address of the file falls back to Vercel's default and is checked on every visit.

## When a new patch arrives

1. Apply the patch or copy the new files as usual.
2. Run `npm run assets`. It updates `index.html` (also inside `srcdoc`), `discovery-radar.html` and the
   rules and `Link` headers in `vercel.json`. Never type a version by hand.
3. Run `npm test`, then commit everything together.

If a patch made from an older copy does not apply because of a `?v=` address, run
`npm run assets:strip`, apply the patch, then run `npm run assets`.

## New or renamed scripts

- A new `.js` or `.mjs` with an `immutable` rule in `vercel.json` is picked up automatically.
- Load it from the HTML with its full address, such as `src="/qa95-parent.js"`. A script that is loaded
  from another script needs its content hash in the file name, like `qa75-direct-gl-50fd60107713.mjs`.
- Remove the rule of a file that no longer exists. The check reports it.
- Do not add an `immutable` rule to HTML pages. They must stay short-lived to hand out new versions.

`index.html` itself may be reused for up to 5 minutes, so an open or just visited page can show the
previous version for that long after a deployment.

Not covered: stylesheets. `qa79-radar-style-3bfaf3d39f8c.css` and `qa79-shell-e5dc9de2d498.css` are
cached for a year too, but their content no longer matches the hash in their name. Rename them when
their content changes. `npm run assets` prints a reminder.
