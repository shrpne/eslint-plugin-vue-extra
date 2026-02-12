import noFalsyDefaultWithOptionalProp from './rules/no-falsy-default-with-optional-prop.js';

const plugin = {
    meta: {
        name: '@shrpne/eslint-plugin-vue-extra',
        version: '0.1.0',
    },
    rules: {
        'no-falsy-default-with-optional-prop': noFalsyDefaultWithOptionalProp,
    },
};

export default plugin;
