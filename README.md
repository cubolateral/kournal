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

You’ll need Node.js 22.12 or later.

```sh
npm ci
npm run dev:ui
```

This opens an offline preview with sample habits. Changes reset when you reload. Click a date square to cycle its status, drag sideways to browse history, or drag a habit name to reorder it. Use the toolbar to search and filter.

## Sync across devices

To use Google sign-in and sync your journal, set up a Firebase project on the Spark plan:

1. Create a Firebase project and web app. Copy its settings into `.env`, using `.env.example` as a guide.
2. Enable Google sign-in in Firebase Authentication. Add `localhost` and your deployment domain to Authorized domains.
3. Create the default Cloud Firestore database in production mode.
4. Deploy the site and Firestore rules (replace `PROJECT_ID` with your Firebase project ID):

```sh
npm run build
npx firebase-tools login
npx firebase-tools deploy --only hosting,firestore --project PROJECT_ID
```

Each account gets private habits and synced journal preferences, including the tracker title, date format, first day of the week, start of day, and Life settings. Language, appearance, motion, and remembered filters stay on the device.

If you are upgrading an existing instance, deploy the updated Firestore rules before using the new journal preferences. Use **Settings → Export journal** to download a JSON copy of your habits and journal preferences.

## Desktop app

Install Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). For Google sign-in, create a **Desktop app** OAuth client in Google Cloud, add its client ID to Firebase Authentication’s Google provider safelist, and put the ID in `GOOGLE_DESKTOP_CLIENT_ID` in `.env`. If the client needs one, put its secret in `GOOGLE_DESKTOP_CLIENT_SECRET` too. Keep `.env` private.

```sh
npm run tauri dev
npm run tauri build
```

The desktop app opens Google sign-in in your system browser. To preview the desktop layout with sample data, run `npm run dev:ui:tauri`.

## License

[MIT](LICENSE) · Copyright © 2026 Kaique Pereira
