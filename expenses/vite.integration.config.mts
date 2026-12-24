import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const path = (relative: string) =>
  fileURLToPath(new URL(relative, import.meta.url));

/** Browser modules with global state, and their request-scoped replacements. */
const REPLACEMENTS = new Map([
  [
    path('./src/crypto/encryptionState.ts'),
    path('./src/integrations/server/encryptionState.ts'),
  ],
  [
    path('./src/shared/utils/authStorage.ts'),
    path('./src/integrations/server/authStorage.ts'),
  ],
  [path('./src/tags/store.ts'), path('./src/integrations/server/tagStore.ts')],
  [path('./src/data/index.ts'), path('./src/integrations/server/data.ts')],
]);

const requestScopedModules = (): Plugin => ({
  name: 'request-scoped-modules',
  enforce: 'pre',
  async resolveId(source, importer, options) {
    if (!importer) return null;
    const resolved = await this.resolve(source, importer, {
      ...options,
      skipSelf: true,
    });
    return (resolved && REPLACEMENTS.get(resolved.id)) || null;
  },
});

/** Bundles the assistant tools for `nextjs/`. The browser build is unaffected. */
export default defineConfig({
  publicDir: false,
  plugins: [requestScopedModules()],
  resolve: { tsconfigPaths: true },
  build: {
    ssr: path('./src/integrations/assistantRuntime.ts'),
    outDir:
      process.env.INTEGRATION_OUT_DIR ||
      path('../nextjs/src/server/expenses/generated'),
    emptyOutDir: false,
    minify: false,
    target: 'node22',
    rollupOptions: {
      // Shared modules also import UI code. None of it runs at import time, so
      // dropping unused imports keeps only what the tools call.
      treeshake: { moduleSideEffects: false },
      // That UI code asks the replacements for names they lack; it is dropped.
      shimMissingExports: true,
      output: {
        entryFileNames: 'assistantRuntime.mjs',
        codeSplitting: false,
        banner:
          '/* eslint-disable */\n// Generated from expenses/src by `yarn build:integration`. Do not edit.',
      },
    },
  },
});
