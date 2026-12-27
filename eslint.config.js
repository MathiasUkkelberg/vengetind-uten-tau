import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const noThree = {
  patterns: [
    {
      group: ['three', 'three/*'],
      allowTypeImports: true,
      message: 'three belongs in src/scene, src/figures and src/fx (main chunk budget).',
    },
  ],
};

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'public/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ['src/**/*.ts'], languageOptions: { globals: globals.browser } },
  {
    files: ['scripts/**/*.mjs', 'tests/**/*.ts', '*.config.{js,ts}'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    // Generator scripts that live with their owner.
    files: ['src/**/verktoy/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    // Keep three.js out of the main chunk: only the lazy 3D folders may import it at run time.
    files: ['src/**/*.ts'],
    ignores: ['src/figures/**', 'src/fx/**', 'src/scene/**'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', noThree] },
  },
  {
    // The 2D view is part of the main chunk although it lives with the scene.
    files: ['src/scene/silhuett.ts'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', noThree] },
  },
  {
    // TECH_SPEC: the engine is pure. Time arrives as TIKK actions, randomness from the seed.
    files: ['src/engine/**/*.ts'],
    ignores: ['src/engine/**/*.test.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded RNG.' },
        { object: 'Date', property: 'now', message: 'Time comes in through TIKK actions.' },
        { object: 'performance', property: 'now', message: 'Time comes in through TIKK actions.' },
      ],
      'no-restricted-globals': ['error', 'window', 'document', 'localStorage'],
    },
  },
);
