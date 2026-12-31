import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import vitest from '@vitest/eslint-plugin';
import angular from 'angular-eslint';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import importX from 'eslint-plugin-import-x';
import regexp from 'eslint-plugin-regexp';
import tseslint from 'typescript-eslint';
import { FOLDER_OF_SYSTEMS, LIST_OF_AGENTS, PARTS } from './harness/map.ts';
import { ownRules } from './harness/own-rules.ts';

/**
 * The set agreed for Gripterm in August 2026, whole, plus the rules of the map.
 * `harness/lint-rules.test.ts` keeps the list of names, so none can go missing
 * in silence. Every `off` says why.
 */
const parts = Object.values(PARTS);
const folders = (wanted) => parts.filter(wanted).map((part) => `${part.folder}/src/**/*.ts`);
const TESTS = ['**/*.test.ts'];
/** Rules for code would fall over a template, so code is named and templates have a block of their own. */
const CODE = ['**/*.ts', '**/*.mjs'];

/** Rules that hold the architecture. Nobody may switch them off in a comment. */
const NEVER_DISABLED = ['gripterm/*', 'no-restricted-globals', 'no-restricted-properties', 'vitest/*', 'max-lines', 'import-x/no-cycle'];

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', '.harness/**', '**/.angular/**'] },
  {
    files: CODE,
    extends: [
      js.configs.recommended,
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
      comments.recommended,
      regexp.configs['flat/recommended'],
      importX.flatConfigs.typescript,
    ],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    settings: { 'import-x/resolver-next': [createTypeScriptImportResolver()] },
    plugins: { '@stylistic': stylistic, gripterm: ownRules },
    rules: {
      // --- excuses -----------------------------------------------------------------
      '@eslint-community/eslint-comments/no-restricted-disable': ['error', ...NEVER_DISABLED],
      '@eslint-community/eslint-comments/require-description': 'error',
      'gripterm/english-only': 'error',
      'gripterm/workaround': 'error',

      // --- size --------------------------------------------------------------------
      complexity: ['error', 10],
      'max-depth': ['error', 3],
      'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 60, skipBlankLines: true, skipComments: true }],
      'max-params': ['error', 4],

      // --- modules -----------------------------------------------------------------
      'import-x/no-cycle': ['error', { ignoreExternal: true }],
      'import-x/no-default-export': 'error',
      'import-x/no-self-import': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports', fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-import-type-side-effects': 'error',

      // --- a dropped promise is the defect the compiler does not see -------------------
      '@typescript-eslint/promise-function-async': 'error',
      '@typescript-eslint/return-await': ['error', 'always'],
      'require-atomic-updates': 'error',
      // An async method with no await is how a port is satisfied by an answer that is ready.
      '@typescript-eslint/require-await': 'off',

      // --- what a signature says ---------------------------------------------------------
      '@typescript-eslint/default-param-last': 'error',
      '@typescript-eslint/explicit-function-return-type': ['error', { allowExpressions: true, allowTypedFunctionExpressions: true, allowHigherOrderFunctions: true }],
      '@typescript-eslint/explicit-member-accessibility': ['error', { accessibility: 'explicit', overrides: { constructors: 'no-public' } }],
      '@typescript-eslint/member-ordering': 'error',
      '@typescript-eslint/method-signature-style': 'error',
      '@typescript-eslint/naming-convention': [
        'error',
        { selector: 'interface', format: ['PascalCase'], custom: { regex: '^I[A-Z]', match: false } },
        { selector: 'typeLike', format: ['PascalCase'] },
        { selector: 'enumMember', format: ['PascalCase'] },
        { selector: 'variable', modifiers: ['const'], format: ['UPPER_CASE', 'camelCase', 'PascalCase'] },
        { selector: ['memberLike', 'variableLike'], modifiers: ['private'], format: ['UPPER_CASE', 'camelCase', 'PascalCase'], leadingUnderscore: 'require' },
      ],
      '@typescript-eslint/no-unnecessary-parameter-property-assignment': 'error',
      '@typescript-eslint/prefer-readonly': 'error',

      // --- values ------------------------------------------------------------------------
      '@typescript-eslint/no-magic-numbers': ['error', {
        ignore: [-1, 0, 1, 2, 100], ignoreArrayIndexes: true, ignoreDefaultValues: true, ignoreEnums: true,
        ignoreNumericLiteralTypes: true, ignoreReadonlyClassProperties: true,
      }],
      '@typescript-eslint/no-shadow': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      '@typescript-eslint/prefer-nullish-coalescing': ['error', { ignorePrimitives: { string: true } }],
      '@typescript-eslint/require-array-sort-compare': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/strict-boolean-expressions': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': ['error', { considerDefaultExhaustiveForUnions: true }],
      // It prefers `!`, which hides the same assumption behind less text.
      '@typescript-eslint/non-nullable-type-assertion-style': 'off',
      curly: ['error', 'multi-line'],
      eqeqeq: ['error', 'smart'],
      'guard-for-in': 'error',
      'no-else-return': 'error',
      'no-param-reassign': 'error',
      'no-throw-literal': 'error',
      'object-shorthand': 'error',
      'one-var': ['error', 'never'],
      'prefer-const': 'error',
      radix: 'error',

      // --- shape: there is no formatter here by choice ---------------------------------------
      '@stylistic/arrow-parens': ['error', 'always'],
      '@stylistic/eol-last': 'error',
      '@stylistic/member-delimiter-style': ['error', { multiline: { delimiter: 'semi', requireLast: true }, singleline: { delimiter: 'semi', requireLast: false } }],
      '@stylistic/no-multiple-empty-lines': ['error', { max: 1 }],
      '@stylistic/no-trailing-spaces': 'error',
      '@stylistic/object-curly-spacing': ['error', 'always'],
      '@stylistic/quotes': ['error', 'single', { allowTemplateLiterals: 'always', avoidEscape: true }],
      '@stylistic/semi': ['error', 'always'],
      '@stylistic/space-before-blocks': 'error',
      '@stylistic/spaced-comment': ['error', 'always'],
    },
  },

  // --- the map: who may use whom, drawn in harness/map.ts ---------------------------------------
  { files: ['{apps,packages,agents}/**/*.ts'], ignores: ['**/*.config.ts'], rules: { 'gripterm/map': 'error' } },
  { files: folders((part) => !part.namesAgents), ignores: [LIST_OF_AGENTS], rules: { 'gripterm/no-agent-names': 'error' } },
  { files: folders(() => true), ignores: [...TESTS, `${FOLDER_OF_SYSTEMS}/**`, 'apps/up/src/testing/**'], rules: { 'gripterm/one-system': 'error' } },
  {
    // The same input gives the same answer.
    files: folders((part) => part.pure),
    ignores: TESTS,
    rules: {
      'no-restricted-globals': ['error', 'process', 'fetch', 'setTimeout', 'setInterval', 'WebSocket', 'window', 'document', 'console'],
      'no-restricted-properties': ['error', { object: 'Date', property: 'now' }, { object: 'Math', property: 'random' }],
    },
  },

  // --- the page: Angular, its templates, and people who use a keyboard or a screen reader ---------
  {
    files: ['apps/panel/src/**/*.ts'],
    extends: angular.configs.tsRecommended,
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/prefer-on-push-component-change-detection': 'error',
      '@angular-eslint/prefer-output-emitter-ref': 'error',
      '@angular-eslint/prefer-signals': 'error',
      // A component is often a class with a decorator and nothing else.
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
    },
  },
  {
    files: ['apps/panel/src/**/*.html'],
    extends: [...angular.configs.templateRecommended, ...angular.configs.templateAccessibility],
    rules: {
      '@angular-eslint/template/button-has-type': 'error',
      '@angular-eslint/template/prefer-control-flow': 'error',
    },
  },

  // --- tests ------------------------------------------------------------------------------------
  {
    files: TESTS,
    plugins: { vitest },
    rules: {
      ...vitest.configs.recommended.rules,
      'vitest/no-alias-methods': 'error',
      'vitest/no-commented-out-tests': 'error',
      'vitest/no-done-callback': 'error',
      'vitest/no-test-prefixes': 'error',
      'vitest/no-disabled-tests': 'error',
      'vitest/no-focused-tests': 'error',
      // A test is a table of inputs and answers: naming each number hides what is tested.
      '@typescript-eslint/no-magic-numbers': 'off',
      'max-lines-per-function': 'off',
      // A row of a table is not a signature.
      'max-params': 'off',
    },
  },

  // --- the config files themselves: their tools read a default export -----------------------------
  { files: ['**/*.config.ts', '*.config.mjs'], rules: { 'import-x/no-default-export': 'off' } },
  { files: ['**/*.mjs'], extends: [tseslint.configs.disableTypeChecked], rules: { '@typescript-eslint/explicit-function-return-type': 'off', '@typescript-eslint/no-magic-numbers': 'off' } },
);
