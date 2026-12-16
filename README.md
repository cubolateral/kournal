<p align="center">
  <img src="static/icon.png" alt="Kournal logo" width="128" />
</p>

<h1 align="center">Kournal</h1>

<p align="center">
  My own bullet journal for tracking habits and tasks, made because none of the apps i used were quite what i wanted.
</p>

<br />

## Screenshots

[Desktop](#desktop) · [Mobile](#mobile)

### Desktop

#### Dark

![Habit tracker on desktop in dark mode](docs/screenshots/desktop-habits-dark.png)

![Habit calendar and score on desktop in dark mode](docs/screenshots/desktop-habit-detail-dark.png)

![Completions by weekday and best streaks on desktop in dark mode](docs/screenshots/desktop-habit-completions-dark.png)

![Year overview on desktop in dark mode](docs/screenshots/desktop-year-dark.png)

#### Light

![Habit tracker on desktop in light mode](docs/screenshots/desktop-habits-light.png)

![Habit calendar and score on desktop in light mode](docs/screenshots/desktop-habit-detail-light.png)

![Completions by weekday and best streaks on desktop in light mode](docs/screenshots/desktop-habit-completions-light.png)

![Year overview on desktop in light mode](docs/screenshots/desktop-year-light.png)

### Mobile

| Dark                                                                                                                                              | Light                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/mobile-habits-dark.png" alt="Habit tracker on mobile in dark mode" width="340" />                                      | <img src="docs/screenshots/mobile-habits-light.png" alt="Habit tracker on mobile in light mode" width="340" />                                      |
| <img src="docs/screenshots/mobile-habit-detail-dark.png" alt="Habit detail on mobile in dark mode" width="340" />                                 | <img src="docs/screenshots/mobile-habit-detail-light.png" alt="Habit detail on mobile in light mode" width="340" />                                 |
| <img src="docs/screenshots/mobile-habit-completions-dark.png" alt="Completions by weekday and best streaks on mobile in dark mode" width="340" /> | <img src="docs/screenshots/mobile-habit-completions-light.png" alt="Completions by weekday and best streaks on mobile in light mode" width="340" /> |
| <img src="docs/screenshots/mobile-year-dark.png" alt="Year overview on mobile in dark mode" width="340" />                                        | <img src="docs/screenshots/mobile-year-light.png" alt="Year overview on mobile in light mode" width="340" />                                        |

## Run it

See [DEVELOPMENT.md](DEVELOPMENT.md) for platform setup, USB testing, package builds, and local storage paths.

You’ll need Node.js 22.12 or later.

```sh
npm ci
npm run dev:ui
```

This opens an offline preview with sample habits. Changes reset when you reload. Click a date square to cycle its status, drag sideways to browse history, or drag a habit name to reorder it. Use the toolbar to search and filter.

## Offline storage and backups

Kournal saves your journal automatically on the device. Open **Settings → Export journal** to save a JSON file with your habits, history, and journal preferences. **Import journal** restores a Kournal JSON export, including exports from the previous version. Import replaces the current journal after confirmation and saves the previous file as `journal.before-import.json` in the app data directory.

The app uses the operating system's app data directory for the journal and its app config directory for device preferences such as language, appearance, and motion. Copy exports to another device or drive to protect against device loss. To move a journal from an older Kournal build, export it there before switching and import the JSON in the current app.

## Native apps

Install Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
npm run tauri dev
```

### Build installers

| Package                    | Build host | Command                                     |
| -------------------------- | ---------- | ------------------------------------------- |
| Windows installer (`.exe`) | Windows    | `npm run tauri build -- --bundles nsis`     |
| Linux AppImage             | Linux      | `npm run tauri build -- --bundles appimage` |

The Tauri build prints the path of each installer.

To build the Windows x64 installer from Linux, install LLVM, LLD, NSIS, and `cargo-xwin` as described in the [Tauri cross-compilation guide](https://v2.tauri.app/distribute/windows-installer/#build-windows-apps-on-linux-and-macos). Then run:

```sh
rustup target add x86_64-pc-windows-msvc
npm run tauri build -- --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis
```

### Build an Android APK

Set up the Android SDK, NDK, and JDK using the [Tauri Android prerequisites](https://v2.tauri.app/start/prerequisites/#android). To build an installable debug APK for an ARM64 phone, run:

```sh
npm run tauri android init
npm run tauri android build -- --debug --target aarch64 --apk
```

Run `android init` once per checkout. Building the APK works without an emulator or a connected phone. The debug APK is for testing. To distribute a release APK, [configure signing](https://v2.tauri.app/distribute/sign/android/) and build without `--debug`.

### Test on an Android phone

Enable USB debugging on the phone, connect it, and approve the debugging prompt. Forward port 5173 over USB and run Tauri with the same loopback address as the Vite server.

```sh
"$ANDROID_HOME/platform-tools/adb" reverse tcp:5173 tcp:5173
npm run tauri android dev -- --host 127.0.0.1
```

Tauri installs the development build over USB. Keep the command running while editing the frontend for live updates. To preview with sample data on a PC, run `npm run dev:ui` in the browser or `npm run dev:ui:tauri` in the desktop app.

## License

[MIT](LICENSE) · Copyright © 2026 Kaique Pereira
