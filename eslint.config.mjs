// Análisis estático de Nicole (npm run lint). Reglas recomendadas de ESLint más las de mantenibilidad que mide Sonar.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['public/vendor/**', 'node_modules/**', '.wrangler/**'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.browser, ...globals.worker } },
    rules: {
      eqeqeq: ['error', 'smart'],
      'no-empty': ['error', { allowEmptyCatch: false }],
      'no-unused-vars': 'error',
      'max-depth': ['warn', 4],
      // Las vistas de Preact del frontal aún superan este umbral (ver CHANGELOG 1.1.0): aviso, no error
      complexity: ['warn', 15],
    },
  },
  { files: ['tests/**', 'scripts/**'], languageOptions: { globals: { ...globals.node } } },
];
