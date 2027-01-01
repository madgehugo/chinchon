# The phone apps

[Back to the README](../README.md)

## Install on your phone

From the GitHub Pages link the game installs as an app: its own icon on the home screen, full screen with no
browser bars, and it opens without a network once it has been opened online once.

* **iPhone / iPad (Safari):** open the link, tap Share, then **Add to Home Screen**.
* **Android (Chrome):** open the link, then tap **Install** when offered, or menu (⋮) → **Add to Home screen** / **Install app**.

Updates: while online the app always loads the newest files (see `sw.js`), so once a push to `main` has passed the
tests and is published, it reaches installed copies the next time they open. If the network does not answer within 4 seconds, the saved copy opens instead. Installing needs https, so it does not work from a file opened from disk.

**The blurred top on iPhones.** Since iOS 26 the system blurs the top of an installed page, with the title and the pop-ups there, unless two things are right:
the page does not ask for a see-through status bar (`apple-mobile-web-app-status-bar-style` in `index.html`), and a fixed element of one solid colour is at its top edge (`#status-strip` in `style.css`).
The strip must be there on every screen (`tests/browser/pwa.js` checks that). Whether iOS then leaves the top alone, only an iPhone or its simulator shows (tried with iOS 27.2). iOS notes the first of the two when the icon is added, so **an icon from before
2027 stays blurred** until the game is added to the home screen again. The new icon starts without the records, charms and unfinished games of the old one, which keeps its own. **Move your progress**, in Settings on the title screen, takes them along:
copy the code in the old icon, paste it in the new one, and only then remove the old one. In an old icon that sheet explains this (`onOldIcon` in `ui_move.js`).

## Phone app (App Store and Google Play)

The store apps are the same files inside [Capacitor](https://capacitorjs.com), a native shell that shows the game
full screen in the phone's own web view. Everything for it lives in `app/`, the one folder with dependencies; the game
itself still has none, and never loads anything from `app/`.

| In `app/` | What it is |
| --- | --- |
| `package.json` | Capacitor and its `App` plugin (Android's back button), pinned to exact versions, and the commands below. |
| `capacitor.config.json` | App id `io.github.madgehugo.chinchon` (permanent once published), name, launch colour, Android system bars. |
| `copy_web.js` | Copies the game into `www/` (git-ignored). The file list is `APP_FILES` in `sw.js`, so there is one list to keep. |
| `ios/`, `android/` | The native projects for Xcode and Android Studio, made by Capacitor. Committed: signing and version numbers live there. |

**Once:** install Xcode (Mac App Store; then `sudo xcode-select -s /Applications/Xcode.app` and open it once) and
Android Studio (it brings its own Java; open it once to install the SDK and an emulator). Then `cd app && npm install`.
(`app/android` uses Gradle 9.5.1 instead of the 8.14.3 Capacitor sets up, because the Java that comes with Android
Studio, version 25, is too new for 8.14. Gradle 9.6 and later do not work with the Android plugin in use, so stay on 9.5
until Capacitor moves to a newer one.)

**After changing the game:** `cd app && npm run sync` (copies the files into both native projects), then build:
`npm run ios` opens Xcode (choose a simulator or your phone, press Run); `npm run android` opens Android Studio (Run).
After changing `icon.svg`, `node tools/make_icons.js` also redraws the native icons and launch screens.
Inside the app `native.js` sees `window.Capacitor` (`NATIVE_APP`). `start.js` then skips the service worker, saves on the native `pause` event (Android's web view does not always report going to the background) and handles the back button (in a browser `ui.js` does that, through the page's history).

**Upright on phones:** the apps lock phones to portrait and let tablets turn. iOS does it in `Info.plist` (the iPhone list
of orientations has no landscape, the iPad list does), Android in `MainActivity.java` (portrait if the screen's
smallest width is under 600dp, because a lock in the manifest would hold tablets too).

**Store pictures:** `node tools/make_store.js` takes the screenshots for both stores: five moments with fixed cards,
in both languages, in the sizes the stores ask for, into `app/store/screenshots/` (git-ignored; made again at any time). Moments,
captions and sizes are lists at the top of that file. Google Play also asks for a 1024x500 banner:
`app/store/banner-en.png` and `banner-es.png`, drawn from `app/store/banner.html` by `node tools/make_social.js`.

**Versions:** each upload needs a higher build number. iOS: Xcode → the App target → General → Version and Build.
Android: `versionName` and `versionCode` in `app/android/app/build.gradle`.

**Publishing checklist**

* Privacy policy URL for both stores: `https://madgehugo.github.io/chinchon/privacy.html` (`privacy.html`).
* iOS ([Apple Developer Program](https://developer.apple.com/programs/), $99/year): in Xcode set your Team under
  Signing & Capabilities; Product → Archive → Distribute → App Store Connect. In App Store Connect create the app
  (same bundle id), add screenshots (`iphone-*` and `ipad-13` from `tools/make_store.js`), description, age rating and App Privacy (see "Store privacy answers" below); test with
  TestFlight, then submit for review.
* Android ([Google Play Console](https://play.google.com/console), $25 once): Build → Generate Signed App Bundle
  (.aab). **Back up the keystore and its passwords**: every update must be signed with it. In the Console: store
  listing (the `android-*` screenshots and the banner), Data safety (see "Store privacy answers" below), content rating, then a closed test (new personal
  accounts need 12 testers for 14 days) before production.

**Store privacy answers.** Since online play, the app sends two things to the game server: the **nickname** you
type and your **moves**. The server only uses them to run the game, keeps them in memory while the room exists
(at most 30 minutes after everyone has left, or until a restart), never saves them to disk, and shares them with
nobody. There are no accounts, adverts, analytics or tracking. The stores reword their forms now and then, so
match these answers to the current wording. They must agree with `privacy.html`; if the game ever sends something
new, update all three.

* **App Store Connect → App Privacy:**
  * "Do you or your third-party partners collect data from this app?" **Yes.**
  * **Identifiers → User ID.** Apple's examples include "screen name", which is what the nickname is.
  * **User Content → Gameplay Content.** Apple's examples include multiplayer gameplay.
  * For each of the two:
    * Purpose: **App Functionality** only.
    * Linked to the user's identity: **No**. There is no account, and nothing ties the name to a person.
    * Used for tracking: **No.**
* **Play Console → Data safety:**
  * "Does your app collect or share any of the required user data types?" **Yes.**
  * "Is all of the user data collected by your app encrypted in transit?" **Yes** (the connection is `wss://`).
  * Account creation: the app has **no accounts**.
  * Data types, each **collected, not shared**:
    * **Personal info → Name.** Google's definition includes "nickname".
    * **App activity → App interactions**, for the moves.
  * For each of the two:
    * Processed ephemerally: **No**. It is kept for the life of the room, which is longer than one request.
    * Collection: **optional**. You can play without going online.
    * Purpose: **App functionality** only.
  * The hosting company (Render) is a service provider working for you, so this does not count as "sharing" in
    Google's sense.
  * Deletion: the data is deleted by itself when the room is thrown away, and there is nothing stored to ask to
    delete. Say so if the form asks.
* **Feedback reports** (Report a bug or send an idea) add, only when a player chooses to send one: the
  **message** they type, an optional **email address** for an answer, and for bug reports a few **diagnostics**
  (browser and device as the user agent, screen size, web or store app, language, game settings and where the game
  is; no cards, no names). They are passed on to the developer as an issue in a private GitHub repository and kept
  there until deleted; the game server keeps no copy.
  * App Store: **User Content → Customer Support**, **Contact Info → Email Address** (optional) and **Diagnostics →
    Other Diagnostic Data**; purpose **App Functionality** (and Apple's "Developer's Advertising" etc. **no**);
    tracking **No**; the email address is **linked** to the user (it names them), the others are not.
  * Play Console: **Messages → Other in-app messages**, **Personal info → Email address** (optional) and **App info
    and performance → Diagnostics**; collected, not shared (GitHub and Render are service providers); optional;
    purpose **App functionality**; not processed ephemerally; deletion on request (by email or an issue).
* **Reports about a player** add nothing new to the forms: the nickname (Identifiers → User ID; Personal info → Name) and the
  room code go to the developer in the same way as a feedback report, without saying who sent it.
* **For the reviewers** (Apple's rule 1.2 on what people show each other): nicknames are the only text, and the server filters
  them; Hide and Report are behind the "⋯" by each person in the room panel; the host can remove a player, who cannot come back; the
  developer can be reached through Report a bug or send an idea, and the privacy page.
* **Not declared:** the IP address that every internet connection carries. It is kept in memory for the limits per address and
  to keep out players whom a host removed, never written down or turned into a location; only Render's ordinary connection logs see it (mentioned in `privacy.html`).
