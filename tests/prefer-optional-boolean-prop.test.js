import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RuleTester } from 'eslint';
import parser from '@typescript-eslint/parser';
import rule from '../rules/prefer-optional-boolean-prop.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const fixtureFile = path.join(__dirname, 'fixtures', 'component.ts');

const ruleTester = new RuleTester({
    languageOptions: {
        parser,
        ecmaVersion: 'latest',
        sourceType: 'module',
        parserOptions: {
            project: path.join(__dirname, 'tsconfig.json'),
            tsconfigRootDir: __dirname,
        },
    },
});

ruleTester.run('prefer-optional-boolean-prop', rule, {
    valid: [
        {
            filename: fixtureFile,
            code: `withDefaults(defineProps<{ enabled: boolean }>(), { enabled: true });`,
        },
        {
            filename: fixtureFile,
            code: `withDefaults(defineProps<{ enabled?: boolean }>(), {});`,
        },
        {
            filename: fixtureFile,
            code: `withDefaults(defineProps<{ count: number }>(), {});`,
        },
        {
            filename: fixtureFile,
            code: `withDefaults(defineProps<{ modelValue: boolean; count: number }>(), { count: 1 });`,
        },
        {
            filename: fixtureFile,
            code: `withDefaults(defineProps<{ modelValue: boolean; count: number }>(), { modelValue: false, count: 1 });`,
        },
        {
            filename: fixtureFile,
            code: `
                defineEmits<{ (e: 'update:title', value: boolean): void }>();
                withDefaults(defineProps<{ title: boolean; count: number }>(), { title: false, count: 1 });
            `,
        },
        {
            filename: fixtureFile,
            code: `
                defineEmits(['update:expanded']);
                withDefaults(defineProps<{ expanded: boolean; count: number }>(), { expanded: false, count: 1 });
            `,
        },
    ],
    invalid: [
        {
            filename: fixtureFile,
            code: `withDefaults(defineProps<{ enabled: boolean; count: number }>(), { count: 1 });`,
            output: `withDefaults(defineProps<{ enabled?: boolean; count: number }>(), { count: 1 });`,
            errors: [{ messageId: 'requiredBooleanNoDefault', data: { name: 'enabled' } }],
        },
        {
            filename: fixtureFile,
            code: `withDefaults(defineProps<{ enabled: boolean; count: number }>(), { enabled: false, count: 1 });`,
            output: `withDefaults(defineProps<{ enabled?: boolean; count: number }>(), { enabled: false, count: 1 });`,
            errors: [{ messageId: 'requiredBooleanFalseDefault', data: { name: 'enabled' } }],
        },
        {
            filename: fixtureFile,
            code: `
                interface Props {
                    enabled: boolean;
                    count: number;
                }
                withDefaults(defineProps<Props>(), { count: 1 });
            `,
            errors: [{ messageId: 'requiredBooleanNoDefault', data: { name: 'enabled' } }],
        },
        {
            filename: fixtureFile,
            code: `
                interface Props {
                    enabled: boolean;
                    count: number;
                }
                withDefaults(defineProps<Props>(), { count: 1 });
            `,
            output: `
                interface Props {
                    enabled?: boolean;
                    count: number;
                }
                withDefaults(defineProps<Props>(), { count: 1 });
            `,
            options: [{ fixReferencedTypes: true }],
            errors: [{ messageId: 'requiredBooleanNoDefault', data: { name: 'enabled' } }],
        },
    ],
});

const noTypeInfoTester = new RuleTester({
    languageOptions: {
        parser,
        ecmaVersion: 'latest',
        sourceType: 'module',
    },
});

noTypeInfoTester.run('prefer-optional-boolean-prop (without type info)', rule, {
    valid: [],
    invalid: [
        {
            code: `
                withDefaults(defineProps<{ enabled: boolean }>(), {
                    enabled: false,
                });
            `,
            errors: [{ messageId: 'requiresTypeInfo' }],
        },
    ],
});
