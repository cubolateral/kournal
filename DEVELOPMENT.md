# Developing Kournal

Kournal is an offline Bullet Journal built with SvelteKit, Svelte 5, TypeScript, Tailwind CSS, and Tauri 2. The same frontend runs in the native Windows, Linux, and Android apps. Tauri bundles the static frontend and handles filesystem access. The browser preview uses sample habits so you can work on the interface without opening a personal journal.

## First run

Install Git and Node.js 22.12 or later. Install stable Rust through [rustup](https://rustup.rs/) when working on a native build.

```sh
git clone https://github.com/cubolateral/kournal.git
cd kournal
npm ci
npm run dev:ui
```

Open the URL printed by Vite. Use the browser's responsive tools to test phone widths. The preview resets its sample journal when you reload. Follow [AGENTS.md](AGENTS.md) for project conventions.

| Command                                         | When to use it                                               |
| ----------------------------------------------- | ------------------------------------------------------------ |
| `npm run dev:ui`                                | Preview the interface in a browser with sample data.         |
| `npm run dev:ui:tauri`                          | Preview sample data in the desktop WebView on port 5174.     |
| `npm run tauri dev`                             | Run the desktop app with local journal storage on port 5173. |
| `npm run tauri android dev -- --host 127.0.0.1` | Run on an Android phone through the USB setup below.         |

## Windows

Install the [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/#windows), including the **Desktop development with C++** workload, a Windows SDK, and the WebView2 runtime. Use the Rust MSVC toolchain. Open a fresh PowerShell after installing the tools and run the commands from the project directory.

```powershell
npm ci
npm run tauri dev
```

Build a standalone executable with `npm run tauri build -- --no-bundle`. Find `kournal.exe` under `src-tauri/target/release/`. It uses the installed WebView2 runtime and saves the journal in the same app data directory as the installed app.

When you need an installer, run `npm run tauri build -- --bundles nsis`. The setup executable appears under `src-tauri/target/release/bundle/nsis/`. For a Windows x64 build from Linux, follow the [Tauri cross-compilation setup](https://v2.tauri.app/distribute/windows-installer/#build-windows-apps-on-linux-and-macos) and use:

```sh
rustup target add x86_64-pc-windows-msvc
npm run tauri build -- --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis
```

With an explicit target, Cargo puts the output under `src-tauri/target/x86_64-pc-windows-msvc/release/`.

## Linux

Install the [Tauri prerequisites for your distribution](https://v2.tauri.app/start/prerequisites/#linux), including the WebKitGTK 4.1 development files and the C toolchain. On Debian or Ubuntu the WebKit package is `libwebkit2gtk-4.1-dev`. On Arch it is `webkit2gtk-4.1`. Use the distro instructions for the remaining packages.

```sh
pkg-config --modversion webkit2gtk-4.1 gtk+-3.0
npm ci
npm run tauri dev
```

Build an AppImage with `npm run tauri build -- --bundles appimage`. Look under `src-tauri/target/release/bundle/appimage/`. If the desktop rejects the downloaded file as non-executable, mark it executable with `chmod +x` before opening it. See the [Tauri AppImage guide](https://v2.tauri.app/distribute/appimage/) for packaging across distributions.

## Android

### Install the toolchain

1. Install a full JDK, such as JDK 17 or the JDK shipped with Android Studio. Verify that `javac` is available inside `JAVA_HOME/bin`.
2. Install the [Android command-line tools](https://developer.android.com/tools/sdkmanager) or use Android Studio's SDK Manager. Install Platform-Tools (ADB), SDK Platforms 36 and 37.0, Build-Tools 36.0.0 and 37.0.0, and a side-by-side NDK. Kournal has been built with NDK `29.0.14206865`. The app targets API 37 for compilation, and its Tauri plugins build against API 36.
3. Set `JAVA_HOME` to the JDK folder, `ANDROID_HOME` to the SDK folder, and `NDK_HOME` to the installed NDK version folder. Save the variables in your shell profile on Linux or your user environment on Windows so new terminals inherit them.
4. Run `npm run tauri android init` once per checkout. It generates `src-tauri/gen/android/` and installs missing Rust Android targets. Run it again if the generated project is missing.

If you use the command-line tools on Linux, place them under `$ANDROID_HOME/cmdline-tools/latest/` as described in the [SDK Manager guide](https://developer.android.com/tools/sdkmanager). Once `JAVA_HOME` and `ANDROID_HOME` are set, install the packages and review the license prompts.

```sh
"$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$ANDROID_HOME" \
  "platform-tools" "platforms;android-36" "platforms;android-37.0" \
  "build-tools;36.0.0" "build-tools;37.0.0" "ndk;29.0.14206865"
```

Example for Linux, with a JDK at `/path/to/jdk`. Replace that path with your installation.

```sh
export JAVA_HOME=/path/to/jdk
export ANDROID_HOME="$HOME/Android/Sdk"
export NDK_HOME="$ANDROID_HOME/ndk/29.0.14206865"
"$JAVA_HOME/bin/javac" -version
test -f "$NDK_HOME/source.properties"
```

Example for Windows with Android Studio in the default location.

```powershell
$env:JAVA_HOME = Join-Path $env:ProgramFiles 'Android\Android Studio\jbr'
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$env:NDK_HOME = Join-Path $env:ANDROID_HOME 'ndk\29.0.14206865'
& "$env:JAVA_HOME\bin\javac.exe" -version
Test-Path "$env:NDK_HOME\source.properties"
```

### Run on a phone over USB

Enable developer options and USB debugging on the phone. Connect it with a data cable, unlock it, and approve the debugging prompt. Check that ADB lists it with the status `device`, then forward the Vite port.

```sh
"$ANDROID_HOME/platform-tools/adb" devices
"$ANDROID_HOME/platform-tools/adb" reverse tcp:5173 tcp:5173
npm run tauri android dev -- --host 127.0.0.1
```

In PowerShell, replace each ADB command with `& "$env:ANDROID_HOME\platform-tools\adb.exe"` followed by the same arguments.

Tauri compiles and installs the debug build, then opens it on the phone. Keep the command running while editing frontend files. Vite applies changes or reloads the page as needed. Rust changes trigger another native build. Use `chrome://inspect/#devices` in desktop Chrome to inspect the Android WebView. See the [Tauri mobile development guide](https://v2.tauri.app/develop/) for more on debugging.

### Build an APK

```sh
npm run tauri android build -- --debug --target aarch64 --apk
```

This builds a debug-signed APK for an ARM64 phone without a connected device. The output is usually `src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk`. For a release APK, [configure signing](https://v2.tauri.app/distribute/sign/android/) and build without `--debug`.

The Android development and build commands run `npm run prepare:android`. This applies the [launch theme](src-tauri/android/res/values/themes.xml) and [startup activity](src-tauri/android/MainActivity.kt), and generates launcher icons from [the icon manifest](src-tauri/icons/android.json). The system splash screen has a black background in both appearances. On Android 12 and later, it fades out over the first ready WebView frame while the interface is free to draw underneath. The padded icon foreground keeps the logo within the visible area of adaptive launcher masks. Run the same command after `android init` if you open the generated project directly in Android Studio.

After editing the startup activity or launch theme, restart the Android development command to rebuild and reinstall the APK. Reloading the WebView only updates the frontend.

### Common setup errors

| Error                                  | What to check                                                                                                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Port 5173 is already in use`          | A desktop, Android, or Vite session still owns the port. Stop the previous session with Ctrl+C in the terminal where it started, then retry.                        |
| `Android NDK invalid`                  | `NDK_HOME` must point to an installed version such as `ndk/29.0.14206865`. Check for `source.properties` and reload your shell profile after updating the variable. |
| Gradle reports missing `JAVA_COMPILER` | Point `JAVA_HOME` at a full JDK and check it with `javac -version`.                                                                                                 |
| ADB shows `unauthorized` or no device  | Unlock the phone, confirm the USB debugging prompt, and check the cable and USB connection.                                                                         |
| The phone cannot reach the dev server  | Check `adb reverse --list` for port 5173 and run Tauri with `--host 127.0.0.1`.                                                                                     |

## Where Kournal stores data

The app identifier is `com.cubolateral.kournal`. The native storage commands in [src-tauri/src/storage.rs](src-tauri/src/storage.rs) resolve the directories through Tauri.

| Platform | Journal and pre-import backup                                                                    | Device settings                                                                           |
| -------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| Windows  | `%APPDATA%\com.cubolateral.kournal\`                                                             | Same directory                                                                            |
| Linux    | `$XDG_DATA_HOME/com.cubolateral.kournal/`, usually `~/.local/share/com.cubolateral.kournal/`     | `$XDG_CONFIG_HOME/com.cubolateral.kournal/`, usually `~/.config/com.cubolateral.kournal/` |
| Android  | Private app data directory, usually `/data/user/0/com.cubolateral.kournal/` for the primary user | Same private directory                                                                    |

- `journal.json` stores the journal title, habits, daily records, and journal preferences.
- `settings.json` stores device preferences such as language, theme, and reduced motion. The WebView also keeps a local copy of device preferences for startup and stores remembered filters locally.
- `journal.before-import.json` holds the previous journal when an import replaces an existing file. It is a single local recovery copy. Export the journal to a separate destination for a backup outside the app.

Use **Settings → Data → Export journal** to copy the journal off the device and **Import journal** to restore a supported JSON file. The import validates the file and asks before replacing the current journal. Older Kournal JSON exports are supported. Use sample data when testing import, and export personal data before uninstalling the Android app or clearing its storage. Native development and packaged builds can share the same journal when they use the same app identifier.

The repository also has generated files in `.svelte-kit/`, the static frontend in `build/`, native binaries in `src-tauri/target/`, and the generated Android project in `src-tauri/gen/android/`. Keep these outputs, personal exports, and signing keys out of commits.

## Where to make changes

| Location                                                             | Responsibility                                                                     |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [src/routes/](src/routes/)                                           | App shell, habit screens, calendar, Life, and Settings.                            |
| [src/lib/habits/](src/lib/habits/)                                   | Habit model, backup format, tracker, chart calculations, and shared grid behavior. |
| [src/lib/preferences.ts](src/lib/preferences.ts)                     | Device and journal defaults.                                                       |
| [src-tauri/src/](src-tauri/src/)                                     | Tauri setup, native commands, and local storage.                                   |
| [src-tauri/capabilities/main.json](src-tauri/capabilities/main.json) | Commands and plugin permissions available to the main window.                      |

## Validate a change

```sh
npm run format
npm run check
npm test
npm run build
```

For native changes, run `cargo check --workspace --manifest-path src-tauri/Cargo.toml` and build or run the affected target. For interface changes, check both narrow and wide screens. Use a real Android device to verify touch, keyboard behavior, system back, and import or export file pickers.
