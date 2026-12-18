import { copyFileSync, cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const source = new URL('./res/', import.meta.url);
const resources = new URL('../gen/android/app/src/main/res/', import.meta.url);

cpSync(fileURLToPath(source), fileURLToPath(resources), { recursive: true });

// The generated Android project defines the same theme for day and night.
copyFileSync(
  new URL('values/themes.xml', source),
  new URL('values-night/themes.xml', resources)
);

copyFileSync(
  new URL('./MainActivity.kt', import.meta.url),
  new URL(
    '../gen/android/app/src/main/java/com/cubolateral/kournal/MainActivity.kt',
    import.meta.url
  )
);
