# Kournal — Contributor Guide

Kournal is a personal Bullet Journal for phones and computers. The code is public so anyone can run their own instance. Keep this guide limited to stable rules. The source code is the authority for implementation details.

## Architecture

- Use SvelteKit with Svelte 5, TypeScript, and Tailwind CSS. Bundle the static frontend with Tauri for Windows, Linux, and Android.
- Keep native code in `src-tauri/`. Use the operating system’s app data and config directories for journal data and device preferences.
- Keep the native app usable offline. Use versioned JSON for journal backups and preserve compatibility with existing exports.
- Keep the file structure shallow. Keep code close to the route or feature that uses it and extract shared code when there is actual reuse.

## Stable contracts

- Keep journal data and preferences on the device. Use explicit JSON import and export to move journals between devices.
- Keep the repository safe to publish. Never commit credentials, private keys, or personal journal data.

## API and style boundaries

- Write interface text, code comments, and repository documentation in English. Use Hack for typography and Lucide for icons.
- Keep the interface minimal, responsive, and quick to load. Use clear controls and make the main interactions work with touch and keyboard.
- Use the same controls and action sequence for touch, mouse, and keyboard. In record grids, a short press changes the record. Trigger the ripple only when a record changes. Panning only navigates. Verify the same outcome at phone and desktop widths.
- Define UI hit areas, gesture distances, and gesture limits in CSS pixels. Measure pointer movement with viewport coordinates such as `clientY`. Keep these values independent of physical display resolution and `devicePixelRatio`.
- Use Home as the reference for motion. Draw dot grids on canvas. Share record marks, proximity scaling, press and release effects, and pan dynamics. Keep repulsion in Year and Life. Measure rendered cells when positioning effects. Match the Year and Life outline geometry when drawing focus on a rendered mark. Use shared transition timings for control feedback and chart changes, and respect reduced motion.
- Preserve Kournal's existing visual identity. Use a black or white page background, Hack typography, compact content, and the existing status colors and filled status squares. Avoid dashboard cards, decorative separators, and hover backgrounds. On hover, change the item's own text, icon, or opacity. Keep data tables compact and horizontally pannable on phones.
- Keep detail pages aligned with the main page and use available desktop width. Build calendar and chart histories from reusable square cells sized consistently with the habit tracker. Extend history as the user pans through it.
- Prefer built-in browser and framework features. Add a dependency only when the requested behavior justifies its maintenance cost.
- Keep implementations direct and the scope limited to requested behavior. Reuse existing conventions and avoid speculative abstractions, extra layers, and unnecessary components.
- Keep comments concise and use them to explain decisions the code alone cannot convey.

### Code layout and spacing

- Put a blank line between sibling functions and handlers, including small helpers.
- Separate a function's setup and declaration groups from validation, calculations, state changes, and its final return when those stages change purpose.
- Keep declarations that describe the same state or calculation together, but separate them from the logic that consumes them.
- In Svelte components, keep imports, component state, derived values, effects, handlers, and markup grouped by purpose. Separate these groups when their responsibility changes.
- Put blank lines between CSS rules and distinct selector groups. Keep the declarations within each rule together.
- Avoid uninterrupted blocks that mix unrelated work and excessive blank lines that fragment a single thought. Apply the same judgment across Svelte, TypeScript, CSS, and Rust source files.
- Group test setup, the behavior being exercised, and assertions into distinct blocks. Keep assertions about the same outcome together.

## Validation

After making changes, run `npm run format` to format the code and documentation. Run the project's type checks and static build for code changes. Check the native build when changing Tauri code or configuration. Update setup and build documentation when the corresponding steps change.

## Solo maintenance

- The repository owner creates commits. Leave changes uncommitted.
- Suggest an English Conventional Commit message for the changes in every final response that reports edits.
- Write for the person who will debug and maintain the project without Codex. Favor code they can understand and change locally.
- Keep changes and tests proportional to the behavior. Prefer focused regression coverage for a real failure.
- Fix the underlying cause before adding special cases. Judge each solution by its ongoing maintenance cost.
