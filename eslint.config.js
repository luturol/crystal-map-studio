import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const deepImports = {
  group: ['@crystal-map-studio/*/src/**', '**/packages/*/src/**'],
  message: 'Import a workspace package through its public entry point.',
};
const appImports = {
  group: ['@crystal-map-studio/web', '@crystal-map-studio/web/**', '**/apps/**'],
  message: 'Packages must not depend on applications.',
};
const uiImports = {
  group: ['react', 'react/**', 'react-dom', 'react-dom/**', '@crystal-map-studio/ui'],
  message: 'Only apps/web and packages/ui may depend on React.',
};

const restrictImports = (...patterns) => ({
  '@typescript-eslint/no-restricted-imports': ['error', { patterns }],
});

export default defineConfig(
  globalIgnores([
    '**/dist',
    'coverage',
    'playwright-report',
    'test-results',
    'packages/platform.d.ts',
  ]),
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      ...restrictImports(deepImports),
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        { allowNumber: true },
      ],
    },
  },
  {
    files: ['**/*.tsx', 'apps/web/src/**/*.ts', 'packages/ui/src/**/*.ts'],
    extends: [reactHooks.configs.flat.recommended],
  },

  // Package boundaries. See docs/ARCHITECTURE.md. The patterns cover packages
  // that do not exist yet, so the rule applies from their first commit.
  {
    files: ['packages/**/*.{ts,tsx}'],
    ignores: ['packages/ui/**'],
    rules: restrictImports(deepImports, appImports, uiImports),
  },
  {
    files: ['packages/ui/**/*.{ts,tsx}'],
    rules: restrictImports(deepImports, appImports, {
      group: ['@crystal-map-studio/*'],
      message: 'packages/ui is presentational and must not depend on domain packages.',
    }),
  },
  {
    files: ['packages/{core,pokecrystal,assets,animation}/src/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...Object.keys(globals.browser).filter(
          (name) =>
            !(name in globals['shared-node-browser']) && !(name in globals.builtin),
        ),
      ],
    },
  },
  prettier,
);
