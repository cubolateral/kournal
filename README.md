# Kournal

A personal bullet journal with a compact daily habit tracker, built with SvelteKit, Svelte 5, TypeScript, and Tailwind CSS.

## Development

Use Node.js 22.12 or later.

```sh
npm ci
npm run dev:ui
```

The offline preview uses sample habits; changes reset when you reload. Hack and Lucide are bundled locally.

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

## Firebase

1. Create a Firebase project on the Spark plan. Register a web app and copy the web app's settings to `.env` using `.env.example` as a template.
2. Enable Google as a sign-in provider for Firebase Authentication. Add `localhost` to Authorized domains to use the normal development server with `npm run dev`. Add the deployment domain if it is absent.
3. Create the default Cloud Firestore database in production mode.
4. Build the static site and deploy it with the Firestore rules and index settings. Replace `PROJECT_ID` with your Firebase project ID.

```sh
npm run build
npx firebase-tools login
npx firebase-tools deploy --only hosting,firestore --project PROJECT_ID
```

Firebase Hosting serves the static build. Each account has a private habits collection and synced tracker title, protected by Firestore rules. Review usage against the [Firebase Spark limits](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans).

## License

[MIT](LICENSE) · Copyright © 2026 Kaique Pereira
