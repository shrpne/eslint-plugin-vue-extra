import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RuleTester } from 'eslint';
import parser from '@typescript-eslint/parser';
import rule from '../rules/no-falsy-default-with-optional-prop.js';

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

ruleTester.run('no-falsy-default-with-optional-prop', rule, {
    valid: [
        {
            filename: fixtureFile,
            code: `
                withDefaults(defineProps<{ foo?: string; bar?: boolean; baz: number }>(), {
                    foo: 'value',
                    bar: true,
                    baz: 1,
                });
            `,
        },
        {
            filename: fixtureFile,
            code: `
                withDefaults(defineProps<{ foo: string; bar: boolean }>(), {
                    foo: undefined,
                    bar: false,
                });
            `,
        },
        {
            filename: fixtureFile,
            code: `
                withDefaults(defineProps<{ foo?: string; bar?: boolean }>(), {
                    foo: null,
                    bar: false,
                });
            `,
            options: [{ disallow: ['undefined'] }],
        },
    ],
    invalid: [
        {
            filename: fixtureFile,
            code: `withDefaults(defineProps<{ foo?: string }>(), { foo: undefined });`,
            output: `withDefaults(defineProps<{ foo?: string }>(), {});`,
            errors: [{ messageId: 'disallowedDefault', data: { name: 'foo', value: '`undefined`' } }],
        },
        {
            filename: fixtureFile,
            code: `
                withDefaults(
                    defineProps<{
                        isVisible?: boolean;
                    }>(),
                    {
                        isVisible: undefined,
                    }
                );
            `,
            output: `
                withDefaults(
                    defineProps<{
                        isVisible?: boolean;
                    }>(),
                    {}
                );
            `,
            errors: [{ messageId: 'disallowedDefault', data: { name: 'isVisible', value: '`undefined`' } }],
        },
        {
            filename: fixtureFile,
            code: `withDefaults(defineProps<{ foo: string; bar?: boolean; baz: number }>(), { foo: 'x', bar: false, baz: 1 });`,
            output: `withDefaults(defineProps<{ foo: string; bar?: boolean; baz: number }>(), { foo: 'x',  baz: 1 });`,
            errors: [{ messageId: 'disallowedDefault', data: { name: 'bar', value: '`false`' } }],
        },
        {
            filename: fixtureFile,
            code: `const x = withDefaults(defineProps<{ foo?: string }>(), { foo: undefined, }); const y = 1;`,
            output: `const x = withDefaults(defineProps<{ foo?: string }>(), {}); const y = 1;`,
            errors: [{ messageId: 'disallowedDefault', data: { name: 'foo', value: '`undefined`' } }],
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
                { messageId: 'disallowedDefault', data: { name: 'flagA', value: '`false`' } },
                { messageId: 'disallowedDefault', data: { name: 'flagB', value: '`false`' } },
                { messageId: 'disallowedDefault', data: { name: 'flagC', value: '`false`' } },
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

noTypeInfoTester.run('no-falsy-default-with-optional-prop (without type info)', rule, {
    valid: [],
    invalid: [
        {
            code: `
                withDefaults(defineProps<{ foo?: string }>(), {
                    foo: undefined,
                });
            `,
            errors: [{ messageId: 'requiresTypeInfo' }],
        },
    ],
});
