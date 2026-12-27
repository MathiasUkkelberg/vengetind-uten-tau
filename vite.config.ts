import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';

/** Commit that was built, so check:live can tell a new deploy from an old one. */
function buildId(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'local';
  }
}

/** One port and one dependency cache per agent, so dev servers can run side by side. */
const port = Number(process.env.VUT_PORT ?? 5189);

export default defineConfig({
  base: '/vengetind-uten-tau/',
  cacheDir: `node_modules/.vite-${port}`,
  server: { port, strictPort: true },
  preview: { port, strictPort: true },
  optimizeDeps: { include: ['three'] },
  build: {
    // Question files must stay real assets, outside the JavaScript budget.
    assetsInlineLimit: (file) => (file.endsWith('.json') ? false : undefined),
    rolldownOptions: {
      output: {
        // Name lazy chunks after their folder (scene-, figures-, audio- ...), so bundle reports and tests
        // can tell them apart. Every one of them is otherwise called index-<hash>.js.
        chunkFileNames: (chunk) => {
          const folder = chunk.facadeModuleId?.match(/\/src\/(\w+)\/index\.ts$/)?.[1];
          return folder ? `assets/${folder}-[hash].js` : 'assets/[name]-[hash].js';
        },
      },
    },
  },
  plugins: [
    {
      name: 'vut-build-id',
      transformIndexHtml: () => [
        { tag: 'meta', attrs: { name: 'vut-build', content: buildId() }, injectTo: 'head' },
      ],
    },
  ],
  test: {
    include: ['tests/unit/**/*.test.ts', 'src/**/*.test.ts'],
  },
});
