# QK.rs

QK.rs is a public notebook with one Google-authenticated editor. The home page is a note at `/`. The owner can edit pages from the toolbar. `/x` links to the Pages, Variables, and Hashtags indexes.

A bare link like `/page` inside `/links` opens `/links/page`. Use a Markdown link such as `[Page](/page)` for a top-level destination, or type a full nested path such as `/links/page`.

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

Connect a Streamable HTTP client to `https://qk.rs/x/mcp`. `read_page` returns the public source. `update_page` returns a link showing the exact proposed path and replacement source. Open it in QK.rs and choose **Approve and save** while signed in as the owner. That browser sends the write directly to Firebase using the same rules as the editor.
