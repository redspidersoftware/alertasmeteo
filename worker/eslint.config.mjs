import tseslint from 'typescript-eslint';

export default tseslint.config(
    { ignores: ['dist/**', '.wrangler/**', 'node_modules/**'] },
    ...tseslint.configs.recommended,
    {
        rules: {
            // Deuda de tipos: se reduce gradualmente (ROADMAP «Mantenimiento»).
            '@typescript-eslint/no-explicit-any': 'warn',
            '@typescript-eslint/no-unused-vars': ['warn', {
                argsIgnorePattern: '^_',
                varsIgnorePattern: '^_',
                caughtErrorsIgnorePattern: '^_',
            }],
        },
    },
);
