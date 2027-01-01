import globals from 'globals'

// Plugin react-hooks não está instalado neste projeto; stub apenas para que
// diretivas `eslint-disable react-hooks/exhaustive-deps` existentes não
// gerem erro de "Definition for rule ... was not found" no no-undef.
const reactHooksStub = {
  rules: {
    'exhaustive-deps': {
      meta: {},
      create: () => ({}),
    },
  },
}

export default [
  {
    files: ['src/**/*.js', 'src/**/*.jsx'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
      globals: {
        ...globals.browser,
      },
    },
    plugins: { 'react-hooks': reactHooksStub },
    rules: {
      'no-undef': 'error',
    },
  },
  {
    files: ['src/scripts/**/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: ['src/**/__tests__/**/*.{js,jsx}', 'src/**/*.test.{js,jsx}'],
    languageOptions: {
      globals: {
        ...globals.browser,
        describe: 'readonly',
        it: 'readonly',
        expect: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        vi: 'readonly',
      },
    },
  },
]
