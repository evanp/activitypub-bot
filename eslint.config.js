import { neostandard } from 'neostandard'

export default [
  { ignores: ['**/node_modules/**'] },
  ...neostandard({
    env: ['node']
  }),
  {
    rules: {
      'no-unused-vars': ['error', {
        args: 'none',
        caughtErrors: 'none',
        ignoreRestSiblings: true,
        vars: 'all',
        varsIgnorePattern: '^_'
      }]
    }
  }
]
