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

Connect Dot to `https://qk.rs/x/mcp` using OAuth. Sign in with the owner's Google account and choose **Connect Dot** once. `read_page` returns public source without a connection. Each authenticated `update_page` saves one page and returns the saved source. The owner's connection can be revoked at `/x/connections`.

The Pages project binds its OAuth namespace as `OAUTH_KV`. The private Firebase connection ID is checked before each MCP write, and Firebase checks it again in the same atomic update as the page.


### Enabling owner-only page history

Add `qkrsPageVersions` and `qkrsConfig/versionHistoryEnabled` to the existing production Firebase rules, and update only the `qkrsPages/$key` rule and its three revision fields from this repository. Those notes share a database with other apps: do not replace the full ruleset. Verify an unauthenticated client receives no history. Deploy the matching app version to Cloudflare Pages, then set `qkrsConfig/versionHistoryEnabled` to the boolean `true` from the Firebase admin console. Reload all editor tabs after activation. Older clients are prevented from stripping revision markers from a versioned page. Do not roll the app back to a pre-history build after the flag is enabled without planning the Firebase rule/data rollback.

History starts with the first tracked save, retains up to 20 versions including the current save, and does not reconstruct snapshots that predate activation. Restoring appends another version. Historical text is not included in any public note response. Check the deployment with a disposable owner note, not a real note.
