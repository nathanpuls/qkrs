# QK.rs

QK.rs is a public notebook with one Google-authenticated editor. The home page is a note at `/`. The owner can edit pages from the toolbar. `/x` links to the Pages, Variables, and Hashtags indexes.

Slash links start at the root. Type `/` in Edit to choose `/page` or `/ideas/page`. When a former shorthand would reach an existing child, View also shows that child beside the root link. An old and a new `/page` have identical source, so both get this hint. To settle a link permanently, use the full child path or an explicit Markdown root link such as `[page](/page)`. No notes are migrated. Use `\/page` to show a literal path.

Use `//` at the start of a line or `/* … */` around a block to hide it in View. Put the markers on their own lines for multiple lines. Comments remain in the page source and are not private.

Use Option/Alt + ↑ or ↓ in Edit to move selected text by one source line at the same column, or move a whole paragraph or list subtree with no selection. Hover on a bullet or task to drag among siblings. Escape closes suggestions first when visible. Reopening an unchanged note restores the selection.

Search filters owner page paths and content as you type. Signed-out readers can filter links on the current page. Enter still opens a path directly.

The shortcuts at `/x/shortcuts` are a regular editable notebook page. Use backticks for keys and inline Lucide icons such as `:lucide-search:`, `:lucide-pencil:`, or `:lucide-copy:`. The other reserved app routes remain protected.

## Images and subdomains

A standalone direct image URL, including an Unsplash photo URL, embeds in View. Pasted raster data is decoded and saved as a static PNG (5 MiB input and output, 16 megapixels maximum). This uses the existing Realtime Database. The `qkrsImages` rules protect production uploads. The verified owner can create immutable records, and a public reader with the random image URL can read that image. The owner can list image keys in `/x/images`; visitors cannot enumerate them. Removing a link leaves the image available for history. Base64 adds about one third to storage size.

The subdomain handler checks for an exact current or legacy note before applying a single-line template like `nathanpuls.com/$` in `/n`. An empty note counts as an exact match. A template applies only to incoming subdomain paths, leaving apex navigation available for editing. The `go-qkrs` Worker and Pages use the same resolver. A single link in an exact note redirects directly from the subdomain, including its root. Use a bare URL, a slash link like `/search`, or a standalone Markdown link. Prose or an empty note opens the canonical page.

### Wildcard Worker

Cloudflare runs `workers/go-qkrs.js` separately from the Pages deployment. The route `*.qk.rs/*` points to `go-qkrs`. A more specific `*.qk.rs/` route disables Worker execution at bare roots so the original root rule can send requests to the existing trailing-hyphen endpoint. The Worker passes requests for dedicated hosts (`note`, `t`, `x`) through to their origins. Keep this list in sync when adding dedicated hosts.

Run `node --test tests/subdomain.test.mjs` to verify both entry points. The **Deploy Quackers redirect Worker** workflow publishes a new Worker version without changing Cloudflare routes. Keep the workers.dev endpoint enabled for the root rule.

## Local verification

Use the Node.js version in `.node-version` and Java 21 for the Firebase emulators.

```sh
npm ci
npx playwright install chromium
npx -y firebase-tools@latest emulators:exec --only auth,database --project demo-qkrs "npm test"
npm run build
```

For manual testing, run the same emulators with `emulators:start`, then run `PUBLIC_QKRS_EMULATORS=1 npm run dev`.

## Data and deployment

Existing notes remain readable from `notes`. New saves use `qkrsPages`, with one record per encoded full path. Current records take precedence over legacy records. There is no migration and the old records stay available to legacy readers. Rules make the old `notes` tree read-only and check the verified Google owner on new writes. Public hashtag results check each candidate against its current content.

Merge the top-level notebook entries from `database.rules.json` into the existing Realtime Database rules before deploying the app. Replace the `notes` entry completely to remove its old write grant. Preserve rules for other apps sharing this database. Set `qkrsConfig/ownerEmail` to the verified Google account and `qkrsConfig/ownerAccess` to `true` through the Firebase admin console. Google sign-in must be enabled, with the production and Pages hostnames on the authorized-domain list. Both existing Cloudflare Pages deployment paths use `main`. Keep the existing wildcard redirect Worker in place.

## MCP

Connect Dot to `https://qk.rs/x/mcp` using OAuth. Sign in with the owner's Google account and choose **Connect Dot** once. `read_page` returns public source without a connection. Each authenticated `update_page` saves one page and returns the saved source. The owner's connection can be revoked at `/x/connections`.

The Pages project binds its OAuth namespace as `OAUTH_KV`. The private Firebase connection ID is checked before each MCP write, and Firebase checks it again in the same atomic update as the page.

Put `@images` on its own line in a regular note to insert the owner’s automatic image list. Explicit Markdown links on the same note suppress duplicate automatic entries.
