import eslint from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['dist', 'node_modules', 'esbuild.config.mjs']),
  // The rules of the community directory. A release that breaks one of them is rejected.
  { extends: [obsidianmd.configs.recommended], files: ['src/**', 'manifest.json', 'LICENSE'] },
  { extends: [eslint.configs.recommended, tseslint.configs.strictTypeChecked], files: ['**/*.ts'] },
  { files: ['**/*.ts'], languageOptions: { parserOptions: { projectService: true } } }
);
