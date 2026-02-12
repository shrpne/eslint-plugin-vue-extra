import noFalsyDefaultWithOptionalProp from './rules/no-falsy-default-with-optional-prop.js';
import noBooleanDefaultFalse from './rules/no-boolean-default-false.js';
import noEmptyWithDefaults from './rules/no-empty-defaults.js';
import preferOptionalBooleanProp from './rules/prefer-optional-boolean-prop.js';

const plugin = {
    meta: {
        name: '@shrpne/eslint-plugin-vue-extra',
    },
    rules: {
        'no-falsy-default-with-optional-prop': noFalsyDefaultWithOptionalProp,
        'no-boolean-default-false': noBooleanDefaultFalse,
        'no-empty-defaults': noEmptyWithDefaults,
        'prefer-optional-boolean-prop': preferOptionalBooleanProp,
    },
    configs: {},
};

Object.assign(plugin.configs, {
    recommended: {
        plugins: {
            'vue-extra': plugin,
        },
        rules: {
            'vue/require-default-prop': 'off',
            'vue-extra/no-falsy-default-with-optional-prop': ['error', { disallow: ['undefined'] }],
            'vue-extra/no-boolean-default-false': 'error',
            'vue-extra/no-empty-defaults': 'error',
        },
    },
    // Recommended to use with vue-extra/prefer-optional-boolean-prop
    "recommended-optional-boolean": {
        plugins: {
            'vue-extra': plugin,
        },
        rules: {
            'vue/require-default-prop': 'off',
            'vue-extra/no-falsy-default-with-optional-prop': 'error',
            'vue-extra/prefer-optional-boolean-prop': ['error', { fixReferencedTypes: true }],
            'vue-extra/no-empty-defaults': 'error',
        },
    },
    // Recommended to use with vue/no-boolean-default
    "recommended-no-boolean-default ": {
        plugins: {
            'vue-extra': plugin,
        },
        rules: {
            'vue/require-default-prop': 'off',
            'vue-extra/no-falsy-default-with-optional-prop': 'error',
            'vue-extra/no-empty-defaults': 'error',
        },
    },
});

export default plugin;
