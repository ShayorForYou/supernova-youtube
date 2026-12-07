import js from '@eslint/js';
import globals from 'globals';

// Scripts of the extension are not modules. They share the global scope of the page
const shared = {
   // plugins/NOVA.js
   NOVA: 'readonly',
   // js/plugins.js
   Plugins: 'readonly',
   // js/libs/
   Storage: 'readonly',
   storageMethod: 'readonly',
   SettingsMigration: 'readonly',
   FormManager: 'readonly',
   i18n: 'readonly',
   localizePage: 'readonly',
   // js/optionsBilder.js
   Opt: 'readonly',
   // the extension API
   browser: 'readonly',
   chrome: 'readonly',
   // set by the launcher (js/main.js, Userscript/user.js). Check with "typeof" before use
   _pluginsCaptureException: 'readonly',
   // "required()" is not defined on purpose: a missing argument throws an error
   required: 'readonly',
};

// API of script managers
const userscript = {
   GM_info: 'readonly',
   GM_getValue: 'readonly',
   GM_setValue: 'readonly',
   GM_xmlhttpRequest: 'readonly',
   GM_registerMenuCommand: 'readonly',
   unsafeWindow: 'readonly',
   // defined on build (scripts/build.mjs)
   BUILD_INFO: 'readonly',
   NOVA_LOCALES: 'readonly',
   // Userscript/user.js
   configStoreName: 'readonly',
};

export default [
   { ignores: ['dist/', 'node_modules/', 'test-results/'] },

   js.configs.recommended,

   {
      files: ['js/**/*.js', 'plugins/**/*.js', 'Userscript/**/*.js', 'tests/live/instrument.js'],
      languageOptions: {
         sourceType: 'script',
         globals: { ...globals.browser, ...shared, ...userscript },
         // the userscript is wrapped into a function by the script manager
         parserOptions: { ecmaFeatures: { globalReturn: true } },
      },
      rules: {
         // each file defines globals for other files
         'no-unused-vars': ['error', { vars: 'local', args: 'none', caughtErrors: 'none' }],
         'no-redeclare': ['error', { builtinGlobals: false }],
         // the code base uses "if (a = b())"
         'no-cond-assign': 'off',
         'no-empty': ['error', { allowEmptyCatch: true }],
         'no-inner-declarations': 'off',
         'no-prototype-builtins': 'off',
         'no-useless-escape': 'off',
         'no-case-declarations': 'off',
      },
   },
   {
      files: ['js/background.js'],
      languageOptions: { globals: { ...globals.serviceworker, ...shared } },
   },
   {
      files: ['scripts/**/*.mjs', 'tests/**/*.mjs', 'eslint.config.js'],
      languageOptions: { sourceType: 'module', globals: { ...globals.node } },
   },
];
