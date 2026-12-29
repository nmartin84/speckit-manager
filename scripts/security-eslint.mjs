import parser from '@typescript-eslint/parser'
import security from 'eslint-plugin-security'
import noUnsanitized from 'eslint-plugin-no-unsanitized'
import { policy } from './security-policy.mjs'

export default [{
  files: ['**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'],
  languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } },
  plugins: { security, 'no-unsanitized': noUnsanitized },
  linterOptions: { noInlineConfig: true },
  rules: Object.fromEntries([...policy].map(([id, [severity]]) =>
    [id, ['critical', 'high'].includes(severity) ? 'error' : 'warn'])),
}]
