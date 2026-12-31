# OpenKeys for Android

An Android app that shows OpenKeys full screen in **its own WebView**. Because it doesn't run in Chrome,
Android and parental controls such as Family Link see it as one app, OpenKeys: its time limits and "Always
allowed" apply to it, and Chrome can stay limited or blocked.

A WebView has no Web MIDI, so the app reads the MIDI keyboard itself with Android's MIDI API (a USB MIDI adapter
for a 5-pin keyboard included) and passes the notes to the page. `src/core/input/midi/android.ts` in the web app
presents them as Web MIDI, so the rest of OpenKeys is unchanged. The app also keeps the screen on when the page
asks, lets the page use the microphone (Android asks the first time), and opens the file picker for imports.
It uses only Android's own APIs, no libraries (docs/DECISIONS.md #56).

| | |
| --- | --- |
| The app itself (screens, kid mode, offline piano) | The website, deployed at `https://openkeys-mcnl.vercel.app` |
| The keyboard, screen-on, microphone and file picking | `app/src/main/java/uk/mcnl/openkeys/` |
| Package name, website, version | `app/build.gradle` |

A change to the web app needs no new APK: deploy it and the app picks it up. Rebuild the APK only when the
Android code or `app/build.gradle` changes.

**Not in the app:** sending playback to the keyboard's own speakers (MIDI output), and downloads (backups,
recordings, exported songs). For those, open OpenKeys in Chrome.

> **Values to correct.** `openkeys-mcnl.vercel.app` (the website, `ORIGIN`) and `uk.mcnl.openkeys` (the package
> name, `applicationId` and `namespace`) are placeholders for now; both are in `app/build.gradle`. A package
> name can't change once the app is installed: Android treats the new name as a different app.

## What you need

- JDK 17 and the Android SDK (platform 36), for example:
  `export JAVA_HOME=/usr/lib/jvm/java-17-openjdk ANDROID_HOME=~/Android/Sdk`
- On the tablet: Android 7 or newer, with **Android System WebView** up to date (it updates from the Play Store).

## 1. Create the signing key (once)

Android only installs signed apps, and only accepts an update signed with the same key. **Keep the key and its
passwords safe and backed up outside git**: without them you can't update the installed app. `.gitignore`
ignores `*.keystore`, `*.jks` and `keystore.properties`, but keep the key outside the repository anyway.

```sh
keytool -genkeypair -v -keystore ~/keys/openkeys-upload.keystore -alias openkeys \
  -keyalg RSA -keysize 2048 -validity 10000
```

`keytool` asks for a password and a name; the name can be anything. Then create `android/keystore.properties`:

```properties
storeFile=/home/you/keys/openkeys-upload.keystore
storePassword=…
keyAlias=openkeys
keyPassword=…
```

## 2. Build the APK

```sh
cd android
./gradlew assembleRelease
```

With `keystore.properties` this writes the signed `app/build/outputs/apk/release/app-release.apk`; without it,
`app-release-unsigned.apk`, which Android won't install. For testing, `./gradlew assembleDebug` builds
`app/build/outputs/apk/debug/app-debug.apk`, signed with this computer's debug key.

## 3. Install it on the tablet with adb

1. On the tablet: **Settings / About tablet**, tap **Build number** seven times to unlock developer options,
   then turn on **Settings / System / Developer options / USB debugging**.
2. Connect the tablet by USB and accept the "Allow USB debugging?" prompt on it.
3. From `android/`:
   ```sh
   adb devices                              # the tablet should be listed as "device"
   adb install -r app/build/outputs/apk/release/app-release.apk
   adb shell am start -n uk.mcnl.openkeys/.MainActivity
   ```

`-r` replaces an installed copy and keeps its data, but only when it is signed with the same key. Switching from
the debug build to the release build needs `adb uninstall uk.mcnl.openkeys` first, which deletes the app's data:
make a backup first (below).

The tablet's USB port is also where the MIDI adapter goes, so unplug the computer after installing (or use
`adb tcpip 5555` and `adb connect <tablet-ip>:5555` to stay connected over Wi-Fi while the keyboard is in).

USB debugging can be turned off again once the app is installed.

## Progress and backups

The app keeps progress (stars, settings, imported songs) in its own storage. It is not shared with OpenKeys in
Chrome, and the earlier Chrome-based version of the app kept it in Chrome. To move progress across: in Chrome,
**Settings / Data / Export backup**, then in the app, **Settings / Data / Import backup** and pick that file.

## Family Link

- Set **OpenKeys** to **Always allowed** (or give it its own limit) under **Controls / App limits**. Chrome's
  limits and website filters no longer affect it.
- The app only opens OpenKeys's own pages; links to other sites open in the browser, where Chrome's rules apply.

## On the tablet

- **MIDI.** Plug the keyboard in (with the USB adapter) before or after opening the app; it is picked up either
  way, and choosing "MIDI keyboard" once in OpenKeys is enough. No permission prompt.
- **Microphone.** The first time it is used, Android asks to allow the microphone for OpenKeys.
- **Offline.** The first launch downloads the app and the piano sounds (about 26 MB). After "OpenKeys is ready
  to work offline" it runs without a connection.
- **Kid mode on every launch**: Settings / Practice / Kid mode / "Open in kid mode every time". A grown-up
  leaves kid mode by holding the round button in its corner for 2 seconds.
