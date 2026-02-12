import { RuleTester } from 'eslint';
import parser from '@typescript-eslint/parser';
import rule from '../rules/no-empty-defaults.js';

const ruleTester = new RuleTester({
    languageOptions: {
        parser,
        ecmaVersion: 'latest',
        sourceType: 'module',
    },
});

ruleTester.run('no-empty-defaults', rule, {
    valid: [
        {
            code: `
                withDefaults(defineProps<{ foo?: string }>(), {
                    foo: 'x',
                });
            `,
        },
        {
            code: `defineProps<{ foo?: string }>();`,
        },
    ],
    invalid: [
        {
            code: `withDefaults(defineProps<{ foo?: string }>(), {});`,
            output: `defineProps<{ foo?: string }>();`,
            errors: [{ messageId: 'noEmptyWithDefaults' }],
        },
        {
            code: `const p = withDefaults(defineProps<{ enabled?: boolean }>(), {});`,
            output: `const p = defineProps<{ enabled?: boolean }>();`,
            errors: [{ messageId: 'noEmptyWithDefaults' }],
        },
    ],
});
