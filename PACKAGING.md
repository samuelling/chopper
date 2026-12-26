# Packaging Ashland (Mac, Windows, iPad), free

The Mac app is out as a .dmg (built on GitHub, below). The rest is what is in place, and the steps for when it is time.

## What is ready now

- **Self-contained.** Nothing loads from the internet: three.js is in `vendor/`, the three fonts are in
  `assets/fonts/` (SIL Open Font License), and the map and environmental data are baked into `src/`. The one outside
  link is megazine.org in the credits.
- **A clean build.** `npm run build` (Node 18+, no dependencies) writes `dist/`: only the files the game runs on, about
  4 MB, with a version stamp (`dist/version.json`). Screenshots, source data and notes stay out. Every package below
  starts from `dist/`.
- **Installable on iPad and phones, and playable offline.** `manifest.webmanifest` (fullscreen, landscape, icons) and a
  network-first service worker (`sw.js`, web only). On an iPad: Safari, then Share and Add to Home Screen. It opens
  fullscreen with its own icon and plays offline after the first visit.
- **One platform layer.** `src/platform.js` says where the game is running (web, iPad or other tablet, phone, or a
  packaged app) and holds the hooks an app needs: links open in the system browser, and there is a Quit button in the
  pause menu. A wrapper only has to set `window.ashlandApp = { kind, openExternal(url), quit() }`.
- **iPad tuning.** iPads are detected even though iPadOS Safari reports itself as a Mac. They get touch controls, a
  slightly sharper render than phones, and a dashboard that stays clear of rounded corners and the home indicator. The
  pause menu can switch a tablet to keyboard and mouse (for an iPad with a Magic Keyboard or trackpad), and the choice
  is remembered.
- **Icons.** `assets/icons/`: an SVG master, a 1024 px PNG for app stores and installers, and the web sizes (512,
  maskable 512, 192, 180 for iOS, 32 favicon).
- **Apple builds ready to sign.** The Mac app is set up for Developer ID signing and notarization, and an iPad Xcode project
  is generated (below).
- **Notices.** `THIRD_PARTY.md` lists every licence (three.js MIT, fonts OFL, OpenStreetMap ODbL, and public-domain
  USGS, USFWS and MassGIS data). All of them allow free redistribution with attribution, and the credits already carry
  it.

## Mac and Windows: Electron (set up in `packaging/electron/`)

Electron is the recommended wrapper. It bundles the same Chromium the game is built and tested in, so WebGL, pointer
lock (mouse look), fullscreen, the File System Access picker for Claude Code logs, and saving all behave as on the
web. The lighter option, Tauri, uses the system web view. On a Mac that is WKWebView, where pointer lock is known to
fail ("Pointer lock requires the window to have focus"; wry issue #445). That rules it out for a mouse-look game unless
it is fixed.

The wrapper is about 60 lines: `main.cjs` serves `dist/` from a private `app://` origin (ES modules load, saves
persist), sends links to the system browser, and exposes open-link and quit to the game through `preload.cjs`.
Checked in this repo's test environment: the game loads in Electron 45, detects the app, and shows Quit, with no
errors.

    cd packaging/electron
    npm install
    npm start            # builds dist/ and runs the app
    npm run dist:mac     # .dmg (universal: Apple silicon and Intel), on a Mac
    npm run dist:win     # NSIS installer, on Windows (or a Windows CI runner)

The installer is about 100 MB, mostly Chromium. The game itself is 4 MB.

**The Mac .dmg, built on GitHub (no Mac needed).** `.github/workflows/mac-dmg.yml` builds the universal app on
GitHub's macOS runners (free for this public repo) and publishes it as a release, at a stable address:
`https://github.com/samuelling/chopper/releases/latest/download/Ashland-mac.dmg`. Run it from the Actions tab
(**Mac app (DMG)**, **Run workflow**) or push a tag like `v0.9.1`; bump `version` in `packaging/electron/package.json`
for a new release (the same version re-uploads over its release). The repo's secrets are set (since 2026-11-01), so it is signed with Sam's Developer ID (team Y4HDFDP479) and notarized; the notary account is the Apple ID that owns the app-specific password, samling@bu.edu. A first step checks the secrets (sizes and yes/no only) and tests the notary sign-in, so a wrong one fails within a minute. Without secrets the app would be ad-hoc signed: it opens,
but the first time macOS says it cannot verify the developer (System Settings, Privacy & Security, Open Anyway). With
the secrets below it is signed with your Developer ID and notarized, and opens with no warning:

| Repository secret | What |
| --- | --- |
| `MAC_CERT_P12_BASE64` | your Developer ID Application certificate, exported from Keychain Access as .p12, then `base64 -i cert.p12 \| pbcopy` |
| `MAC_CERT_PASSWORD` | the password you gave the .p12 |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | for Apple's notary service (as below) |

**Signing (Mac).** You have an Apple Developer membership, so the Mac build can be signed and notarized and open with no
warning. The config is in place: hardened runtime, the entitlements Electron needs (`build/entitlements.mac.plist`),
and `notarize: true`. On your Mac:
1. In Xcode, Settings, Accounts, create a **Developer ID Application** certificate, so it is in your keychain.
2. Make an app-specific password at account.apple.com, and note your Team ID (developer.apple.com, Membership).
3. Build. electron-builder finds the certificate, signs, uploads to Apple's notary service and staples the ticket:

       export APPLE_ID=you@example.com APPLE_APP_SPECIFIC_PASSWORD=xxxx-xxxx-xxxx-xxxx APPLE_TEAM_ID=XXXXXXXXXX
       cd packaging/electron && npm install && npm run dist:mac

**Signing (Windows).** An unsigned installer gets a SmartScreen warning ("Windows protected your PC") until it has been
downloaded enough times. A code-signing certificate (or Azure's signing service) removes it. The Microsoft Store is the
free way round it: registration is free for individual developers, and the Store signs the package.

**Where to give it away:** itch.io and GitHub Releases (free, any build, and the signed Mac build opens cleanly from
either), the Microsoft Store (free for individuals), and the Mac App Store (covered by your membership; it needs a
separate sandboxed `mas` build target, which can come later). Steam charges $100 per game.

## iPad (and iPhone)

1. **Now, free:** the home-screen web app above. There is no store, review or fee, and it updates itself whenever there
   is a connection.
2. **The App Store: the Xcode project is ready** in `packaging/ipad/` (Capacitor 8). It is landscape only, fullscreen,
   with the status bar hidden, the Ashland icon and a dark launch screen. Its bundle ID is `org.megazine.ashland` (change
   it in Xcode if you want your own), and it declares no non-exempt encryption, so there is no export paperwork. Links
   open in an in-app Safari sheet. On your Mac:

       cd packaging/ipad && npm install
       npm run sync        # builds dist/ and copies it into the Xcode project
       npm run open        # opens it in Xcode: pick your team under Signing, then run it on an iPad or archive it

   The project was generated and checked here, but not built: that needs Xcode. Run `npm run sync` again whenever the
   game changes. The game is free, so there is no in-app purchase work.

Things to check on a real iPad: frame rate on older models (`setPixelRatio` in `main.js` caps tablets at 1.4), audio
starting on the first tap, and pointer lock with a trackpad in keyboard-and-mouse mode.

## Play together in the apps

Play together needs the microphone and the network. The iPhone/iPad app's `Info.plist` has `NSMicrophoneUsageDescription`; the Mac apps get it through `extendInfo` in `packaging/electron/package.json`, with `com.apple.security.device.audio-input` in both entitlements files and `com.apple.security.network.client` in the sandboxed Mac App Store one. The privacy manifest still declares no collected data: names and positions pass through the relay in real time and are not stored, and voices go device to device. The App Store privacy answers stay "Data Not Collected". `privacy.html` and `support.html` describe it.

For App Review: invite-only parks (a link or an eight-character code), voice only (no text chat), mute and block per player, a report link (email) in the panel, and the contact address on the support page (Guideline 1.2). A note for the reviewer:

> Play together (title screen or ☰ menu) lets up to six people share one park. To try it on one device: Play together → Open my park shows a code; on a second device or in a browser at samuelling.github.io/chopper, open Play together, enter the code and press Join. MIC turns on voice chat (it is off by default and turns off in the background). Parks are private: only people with the code can join. Each player can be muted or blocked from the panel.

## Before a release

- Choose a licence for the game's own code and art (the repo has none yet; the third-party licences above are fine
  for any choice).
- Bump `version` in `package.json`, `packaging/electron/package.json` and `packaging/ipad/package.json` (and the build
  number in Xcode).
- The dev and testing aids (`?dev=1`, `?skipto=`, `?fire=`, the 9-1-1 and d-r-o-n-e codes) do no harm in a release.
  An app has no address bar, so the URL ones cannot be reached anyway.
