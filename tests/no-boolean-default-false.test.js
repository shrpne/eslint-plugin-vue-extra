import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RuleTester } from 'eslint';
import parser from '@typescript-eslint/parser';
import rule from '../rules/no-boolean-default-false.js';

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

ruleTester.run('no-boolean-default-false', rule, {
    valid: [
        {
            filename: fixtureFile,
            code: `
                withDefaults(defineProps<{ isVisible: boolean; showLabel?: boolean; count: number }>(), {
                    isVisible: true,
                    showLabel: true,
                    count: 1,
                });
            `,
        },
        {
            filename: fixtureFile,
            code: `
                withDefaults(defineProps<{ requiredFlag: boolean; optionalFlag?: boolean; count: number }>(), {
                    requiredFlag: true,
                    optionalFlag: true,
                    count: 1,
                });
            `,
        },
        {
            filename: fixtureFile,
            code: `
                withDefaults(defineProps<{ mode?: 'off' | 'on' }>(), {
                    mode: 'off',
                });
            `,
        },
    ],
    invalid: [
        {
            filename: fixtureFile,
            code: `withDefaults(defineProps<{ isVisible?: boolean }>(), { isVisible: false });`,
            output: `withDefaults(defineProps<{ isVisible?: boolean }>(), {});`,
            errors: [{ messageId: 'noFalseDefault', data: { name: 'isVisible' } }],
        },
        {
            filename: fixtureFile,
            code: `withDefaults(defineProps<{ enabled: boolean; count: number }>(), { enabled: false, count: 1 });`,
            output: `withDefaults(defineProps<{ enabled: boolean; count: number }>(), {  count: 1 });`,
            errors: [{ messageId: 'noFalseDefault', data: { name: 'enabled' } }],
        },
        {
            filename: fixtureFile,
            code: `
                withDefaults(defineProps<{ requiredFlag: boolean; optionalFlag?: boolean; count: number }>(), {
                    requiredFlag: false,
                    optionalFlag: false,
                    count: 1,
                });
            `,
            output: `
                withDefaults(defineProps<{ requiredFlag: boolean; optionalFlag?: boolean; count: number }>(), {
                    count: 1,
                });
            `,
            errors: [
                { messageId: 'noFalseDefault', data: { name: 'requiredFlag' } },
                { messageId: 'noFalseDefault', data: { name: 'optionalFlag' } },
            ],
        },
        {
            filename: fixtureFile,
            code: `
                withDefaults(defineProps<{
                    textValue?: string;
                    flagA?: boolean;
                    flagB?: boolean;
                    flagC?: boolean;
                    computeFlag?: () => boolean;
                }>(), {
                    textValue: "",
                    flagA: false,
                    flagB: false,
                    flagC: false,
                    computeFlag: () => false,
                });
            `,
            output: `
                withDefaults(defineProps<{
                    textValue?: string;
                    flagA?: boolean;
                    flagB?: boolean;
                    flagC?: boolean;
                    computeFlag?: () => boolean;
                }>(), {
                    textValue: "",
                    computeFlag: () => false,
                });
            `,
            errors: [
                { messageId: 'noFalseDefault', data: { name: 'flagA' } },
                { messageId: 'noFalseDefault', data: { name: 'flagB' } },
                { messageId: 'noFalseDefault', data: { name: 'flagC' } },
            ],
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

noTypeInfoTester.run('no-boolean-default-false (without type info)', rule, {
    valid: [],
    invalid: [
        {
            code: `
                withDefaults(defineProps<{ foo?: boolean }>(), {
                    foo: false,
                });
            `,
            errors: [{ messageId: 'requiresTypeInfo' }],
        },
    ],
});
