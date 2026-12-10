# Kournal

A personal bullet journal with a compact daily habit tracker. Tauri packages the SvelteKit frontend for desktop, and Firebase Hosting serves it in browsers, including on phones.

## Development

Use Node.js 22.12 or later.

```sh
npm ci
npm run dev:ui
```

The offline preview uses sample habits. Changes reset when you reload. Hack and Lucide are bundled locally.

Click a date square to cycle its status. Drag horizontally to browse history or drag a habit name to reorder it. Search and filter with the toolbar icons. Rename the tracker with the pencil icon; signed-in accounts sync the title.

Format changes with Prettier:

```sh
npm run format
```

Run checks and build:

```sh
npm run check
npm test
npm run build
```

## Desktop

Install Rust and the [Tauri prerequisites for your operating system](https://v2.tauri.app/start/prerequisites/), then run `npm ci` and set up Firebase below. In the Google Cloud console, create an OAuth client of type **Desktop app** for your Firebase project. Add its client ID to the safelist in **Firebase Authentication → Sign-in method → Google**.

Set `GOOGLE_DESKTOP_CLIENT_ID` in `.env`. If your Desktop app client requires a client secret for the token exchange, set `GOOGLE_DESKTOP_CLIENT_SECRET` there as well. These variables are read when compiling Rust. Use only credentials issued for the Desktop app client and keep `.env` outside version control.

```sh
npm run tauri dev
npm run tauri build
```

The installer for your platform is generated under `src-tauri/target/release/bundle/`. On desktop, Google sign-in opens in your system browser. Return to Kournal when the browser prompts you. For a desktop preview with sample data and no Firebase setup, run:

```sh
npm run tauri dev -- --config '{"build":{"beforeDevCommand":"npm run dev:ui -- --host 127.0.0.1 --strictPort"}}'
```

## Firebase

1. Create a Firebase project on the Spark plan. Register a web app and copy the web app's settings to `.env` using `.env.example` as a template.
2. Enable Google as a sign-in provider for Firebase Authentication. For web sign-in, add `localhost` to Authorized domains to use the development server with `npm run dev`. Add the deployment domain if it is absent.
3. Create the default Cloud Firestore database in production mode.
4. Build the static site and deploy it with the Firestore rules and index settings. Replace `PROJECT_ID` with your Firebase project ID.

```sh
npm run build
npx firebase-tools login
npx firebase-tools deploy --only hosting,firestore --project PROJECT_ID
```

Firebase Hosting serves the static build. Each account has a private habits collection and synced tracker title, protected by Firestore rules. Review usage against the [Firebase Spark limits](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans).

## Project layout

- `src/routes/` contains the shared frontend pages. `src/lib/habits/` contains the habit tracker and statistics.
- `src-tauri/` contains the desktop app, packaging assets, permissions, and native Google sign-in.
- `firebase/` contains Firestore rules and indexes. The root `firebase.json` configures their deployment and web hosting.

## License

[MIT](LICENSE) · Copyright © 2026 Kaique Pereira
