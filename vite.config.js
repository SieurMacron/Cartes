import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

// Donne un numéro de version unique au service worker à chaque déploiement,
// pour que les téléphones récupèrent automatiquement la nouvelle version.
function swVersion() {
  return {
    name: 'sw-version',
    closeBundle() {
      const file = path.resolve('dist/sw.js');
      if (fs.existsSync(file)) {
        fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('__BUILD__', String(Date.now())));
      }
    },
  };
}

export default defineConfig({
  base: '/cartes/',
  plugins: [react(), swVersion()],
});
