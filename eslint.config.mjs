/**
 * ESLint flat config — boundary isolasi apps/mod saja (bukan lint style penuh).
 * Lihat .cursor/rules/fw/01-core.mdc §1 · npm run lint:modules
 */
import tseslint from 'typescript-eslint';
import vueParser from 'vue-eslint-parser';
import fwModuleIsolation from './script/eslint-plugin-fw-module-isolation.mjs';

export default [
    {
        ignores: [
            '**/node_modules/**',
            'artifact/**',
            'apps/mod/**/*.d.ts',
            'apps/web/**',
            'apps/api/**',
            'docs/**',
        ],
    },
    {
        files: ['apps/mod/**/*.{ts,js,mjs,cjs}'],
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'module',
            parser: tseslint.parser,
            parserOptions: {
                ecmaVersion: 'latest',
                sourceType: 'module',
            },
        },
        plugins: {
            'fw-mod': fwModuleIsolation,
        },
        rules: {
            'fw-mod/no-cross-module-import': 'error',
            'fw-mod/no-foreign-module-call': 'off',
        },
    },
    {
        files: ['apps/mod/**/*.vue'],
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'module',
            parser: vueParser,
            parserOptions: {
                parser: tseslint.parser,
                ecmaVersion: 'latest',
                sourceType: 'module',
                extraFileExtensions: ['.vue'],
            },
        },
        plugins: {
            'fw-mod': fwModuleIsolation,
        },
        rules: {
            'fw-mod/no-cross-module-import': 'error',
            'fw-mod/no-foreign-module-call': 'error',
        },
    },
];
