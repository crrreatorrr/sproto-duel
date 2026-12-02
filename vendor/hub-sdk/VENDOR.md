# Vendored @metaverse/hub-sdk

- repo: https://github.com/crrreatorrr/metaverse-hub
- branch: claude/fix-all-1201
- sha: 90dfad3
- package: packages/hub-sdk @ 0.12.0
- built with: `node scripts/vendor-sdk.mjs`
- iife: dist/hub-sdk.iife.js (global HubSDK; classic script, not a CDN import)
- iife sha256: 019543fa747ab0ee238cb38a414e06d94fff396782fe2217733cd4f82d28fc3c
- source src/createHubSdk.ts: 9a7c9432a19605344d144ab8f441fbe5d6e714c10ee4877805e8921a170537ac
- source src/entry/core.ts: ca59263f9ea162904943a0c4a69fc8c65c99163c1dbc039c7afa55c7d0544e67
- source src/entry/feedback.ts: 583017abb73c657612457bed30032456d56889117feb0b88ef0fcdcac6d163b0
- source src/entry/mock.ts: 5fd227082dbd49d8fca1aed953f716668960c65ac42ac3ae0a6ebb170f2c494e
- source src/entry/pb-shop.ts: e385a2de897bb5551104728df0bd78680f854b3e0af8fd872f9d99608a2f8f5d
- source src/entry/progress.ts: c56d8661876320cda53d91809be0c0bcf12a9abc9aa15f137ebe64abfea2b9a9
- source src/entry/realtime.ts: 742a6b0d9cc7fe3e925b969f9a7bba11cf5b5e97b6f95e1376a48230b3b1ce78
- source src/env.ts: cd559713b22b8a5659d5f96b0dfbf7ad1d6c1b5cd30d57d0d3dc6b78e256ea4f
- source src/errors.ts: 885c1dd609c6b4ece7ea507bb62cff3e291e187d7173790595acb9fa4b29bcb3
- source src/events.ts: 584d264acb48d7e63746bc63b56767577dd4370a0b5fbdf4ddd73fc0fd2b9f64
- source src/feedback.ts: 3ee200cafc7d07ca4b0c995a56a0d3ef5a6046e262fc62c7aef0bb903e83cf67
- source src/index.ts: 4d1b65f4d8bbe0d5d621892be390d977760e5ba881c5c2bcab25fbef91fff7d6
- source src/live.ts: 3834d2a68249045f2b344c69f0ecf41f6ea7a8b4e84c66579d36d491560f5950
- source src/nakama.ts: f946cc1c16ab883c6315cb855eb18f059d19e2d1eed1972333e1dbd8454ebfa7
- source src/pageShot.ts: 8e562aa07991d5b716d9f83aa2f659dbd43782b5b6e063d411895f52dfc84af9
- source src/pbShop.ts: 3bbeff5bcf3b6e2c724409eadce9907432e1e52b02988938ff5e6f2ebdfe0faf
- source src/progress.ts: c6ad1b176ae5ce9a981c65c051169cae27ba052d204d7e8c5f5b7093d877ec47
- source src/realtime/chatRules.ts: 26913facb5c4c28c0a3529a4ecb6a3a50fadfe067736c74fb571184a9aa81b0e
- source src/realtime/client.ts: d8ba1cd9a95acabb1124e7b761deb667f4670a46dbb9aa46536064916d810bb6
- source src/realtime/friends.ts: d2b309fca509ab6e46def7d4be20e470d7d932f6eacef63287ce7697225f86ef
- source src/realtime/mock.ts: e476f22d8c78c0b1e0dc5cb0e7fc553bfd3534dd22d45920aeb903c8dfa049a7
- source src/realtime/protocol.ts: 9f25c52103c82110eb518043395fed92a71f5c713f70c6e7369072ce988ea14e
- source src/realtime/types.ts: 8783fdfb718b6937bf0fae5e9b0c5d909b163fca23efcb83795828213812c66b
- source src/save.ts: 098fb0a6834e43bdad620c2729b0abf28a9551b8c4ab8cc7cb3428ebba8aea98
- source src/storage.ts: b7166f7c52bf726a24fdedfe712b869099bce10056344dd8a28f989f93904003
- source src/third_party/modern-screenshot.d.ts: 22372ef230b98655ee2597c8c741d75e397405f22dbb5c2f45521e6fe9950056
- source src/third_party/modern-screenshot.js: c1d44ba7cf8a296754c7013a12c79266235550b0564d17487a76e006f8472721
- source src/ticket.ts: b01e1635c7031dd0e6855ecb22b99af1654395c41f0296863b627a31ded41033
- source src/types.ts: 60dab580c0d1509218ce64acc470183738024549d9ef94c2649eb79975c252a3

Layout: `package.json`, `README.md`, `SOURCE.pin.json`, `dist/*.js`, `dist/*.d.ts`, including `dist/hub-sdk.iife.js` (global `HubSDK`). No source maps are included, and `sourceMappingURL` lines are stripped.

Ticket redeem is `authenticateCustom` (`t:` + ticket, create=false) with the Nakama server key as Basic auth, then `profile.get`. Later calls send only the session token.

The previous vendor tracked hub #25 at 947ed4c, which redeemed without the server key. The merged hub server requires it, so every redeem failed and the game ran with no hub session.

0.5.0 adds the realtime client (`createRealtime`, `realtimeFromSdk`), its mock server
(`createMockRealtimeServer`, used by `src/net/hubLobby.test.ts`) and the optional
`getSession` / `refreshSession` / `getLeaderboard`. Sproto Duel uses `realtimeFromSdk` for Online
Duel only, through `HubLobby` (`src/net/HubLobby.ts`): matchmaker quick match with
`{game: "sproto", v}` and the `sproto.room_create` / `sproto.room_join` RPCs served by the hub's
`sproto_arena` match. `submitScore` no longer skips unranked sessions (the server decides), and the
server refuses `sproto_wins` from clients (`server_board`); the game still sends it for Quick Duel
and gauntlet wins, which is harmless.

0.6.0 adds the `sproto-arcade` game, its Relic `breakwater_coin` and the optional `loadSave` / `writeSave`.

0.6.3 (hub main `5cc4e48`, PR #90) is a fix release. No method or type changes. The classic-script
build is `dist/hub-sdk.iife.js`; its sha256 and the source hashes are in the header above and in
`SOURCE.pin.json`.

0.6.4 (hub main `2a82e9e`, PR #117) adds Relics `marina_anchor` (Sproto Coop Battle,
`coop.stage_clear` with stage 1) and `dragon_scale` (Sproto Shooter, `shooter.wave_clear` with
wave 1). No method changes. Sproto Duel does not grant either Relic. The classic-script build is
`dist/hub-sdk.iife.js`; its sha256 and the source hashes are in the header above and in
`SOURCE.pin.json`.

0.7.0 adds in-game feedback: `installFeedback` (the N-N window), `feedbackTransportFromSdk` and the
optional `feedbackAccess` / `submitFeedback`. Sproto Duel's adapter is `src/hub/feedback.ts`.

0.7.1 (hub main `e19c27a`, PR #179) adds one optional field: the live `reportEvent` returns
`tickets`, the Tickets the server credited for that event (20 for a story boss, once per boss per
UTC day), absent when the event paid nothing. Sproto Duel shows it on the story boss win screen
(`src/hub/report.ts`). This copy is from hub main, which also replaces the earlier unmerged 0.7.0
copy from branch `claude/festive-ptolemy-4mg8oe`.

0.7.2 makes the N-N feedback screenshot show the whole page. 0.7.1 copied only canvases, so the
main menu (HTML in `#ui`) came out as the arena behind it. The SDK now draws the page's HTML over
the canvases itself with modern-screenshot (MIT, `dist/third_party/modern-screenshot.js`, loaded on
demand). Sproto Duel needs no adapter code for it. Two changes here help it:
`index.html` loads Google Fonts with `crossorigin="anonymous"` so the fonts can be embedded, and the
title turntable keeps its drawing buffer (`src/ui/TitleStaffPreview.ts`) so it is not blank in the
screenshot. This copy is from hub main `c6627e5` (PR #183, merge `bb0017c`). The SDK
sources match the earlier pin at `5099cb5`; later hub commits did not change the package.

0.8.0 adds `createProgressStore` and `hubVisitStarting` (progress per hub account) and raises the
cloud save limit to 16384 bytes. Sproto Duel keeps the gauntlet's earned progress in one store
(`src/campaign/progress.ts`, used by `Campaign`). This copy is from hub main `b7921f2` (PR #187).

0.9.0 is backward compatible. The live `reportEvent` returns `granted_items`, and Relic ids
this SDK does not know go to `otherRelics` / `grantedOther` instead of being dropped.
`writeSave(data, { keepalive: true })` and `ProgressStore.flushKeepalive()` let a save outlive the
page, the `hub-outbox` IndexedDB is opened once per page, and lean sub-path entries
(`/core`, `/realtime`, `/mock`, `/feedback`, `/progress`, `/pb-shop`, in `dist/entry/`) sit
beside the unchanged root entry. Sproto Duel now sends unsynced gauntlet progress with
`Campaign.flushKeepalive()` on `pagehide`, which also fires when Return to Hub navigates (`src/main.ts`).
God-mode wins still report nothing (`src/hub/link.ts`). This copy is from hub main `a3d94f9` (PR #196).

0.12.0 (hub branch `claude/fix-all-1201` at `90dfad3`, unmerged: the hub PR must merge first) is
backward compatible. Every Nakama request now times out (`requestTimeoutMs`, default 15 s) with a
retryable `HubSdkError` code `timeout` and no status; the outbox keeps `timeout` and `too_soon`
rows queued. Sproto Duel counts both as "sent again next time" (`stillQueued` in
`src/hub/link.ts`). Boot keeps its own 15 s cap on the whole init (`HUB_INIT_TIMEOUT_MS`): init
can make several requests in a row, each with its own timeout. `HUB_EVENT_MAX_CHARS` follows the
hub's new `session.event` limit, 65536 (hub PR #214), so boss replay logs ride along. A report
without `tickets` is read as nothing paid (no toast from a balance rise), and balance reads refresh
"Tickets still earnable today" (`dailyCapLeft`). The game never reports a god-mode win (nor a fair
win later in a god-mode run), so it never needs `reportEvent`'s new `{ godMode: true }` option.
Online Duel's `HubRealtimeTransport` (`src/net/transport.ts`) sends the match-settling ops
(RESULT, FORFEIT, LOG, ACCEPT, DECLINE, REMATCH) with `{ queue: true }`, so the SDK sends them after
a reconnect's re-join instead of dropping them; live INPUT/SNAPSHOT/PING/SIGNAL are not queued. It
sets no reconnect cap: the session's own reconnect grace decides when a lost peer forfeits.

Run the vendor script from the metaverse-hub root: esbuild writes source paths relative to the
working directory into the IIFE, so another working directory changes its sha256.

Re-sync this tree to hub main whenever packages/hub-sdk changes:
`cd /path/to/metaverse-hub && node scripts/vendor-sdk.mjs /path/to/sproto-duel --branch main`, then
`npm install`.
