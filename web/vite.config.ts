import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pwaOptions } from '@freeappstore/sdk/pwa-config';

// Transformers.js loads the ONNX runtime from its pinned CDN address and keeps it in the browser's
// cache, so the 26 MB copy Vite emits is never requested (and is over the store's 25 MB limit).
const dropUnusedRuntime: Plugin = {
  name: 'drop-unused-onnx-runtime',
  generateBundle(_, bundle) {
    for (const file of Object.keys(bundle)) if (/ort-wasm.*(asyncify|jsep).*\.wasm$/.test(file)) delete bundle[file];
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), VitePWA(pwaOptions()), dropUnusedRuntime],
  worker: { format: 'es' },
});
