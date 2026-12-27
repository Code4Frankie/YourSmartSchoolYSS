import js from '@eslint/js';
import globals from 'globals';

export default [
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: globals.node },
    rules: { eqeqeq: 'error', 'no-var': 'error', 'prefer-const': 'error', 'no-unused-vars': ['error', { argsIgnorePattern: '^(req|res|next)$' }] },
  },
  { files: ['src/**'], ignores: ['src/server.js'], rules: { 'no-console': 'error' } },
  { files: ['tests/**'], languageOptions: { globals: globals.jest } },
];
