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

export default defineConfig({
  base: '/vengetind-uten-tau/',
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
