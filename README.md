# @shrpne/eslint-plugin-vue-extra

Extra ESLint rules for Vue projects.

## Rules

- `no-falsy-default-with-optional-prop`: disallow configured falsy defaults for optional props in `withDefaults(defineProps<...>(), { ... })`.

## Install

```bash
npm i -D @shrpne/eslint-plugin-vue-extra @vue/eslint-config-typescript eslint-plugin-vue
```

## Usage with `@vue/eslint-config-typescript`

```js
// eslint.config.mjs
import pluginVue from 'eslint-plugin-vue';
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript';
import vueExtra from '@shrpne/eslint-plugin-vue-extra';

export default defineConfigWithVueTs(
    pluginVue.configs['flat/essential'],
    vueTsConfigs.recommendedTypeChecked,
    {
        plugins: {
            'vue-extra': vueExtra,
        },
        rules: {
            'vue/require-default-prop': 'off',
            'vue-extra/no-falsy-default-with-optional-prop': 'error',
        },
    },
);
```

`no-falsy-default-with-optional-prop` conflicts with `vue/require-default-prop`, so disable `vue/require-default-prop` when using this rule.

In a TypeScript-first setup, defaults like `undefined` (and often `false` for optional booleans) usually don’t improve type safety: the prop is still optional and remains typed with `| undefined`, so these defaults add noise without meaningfully tightening runtime or static behavior.

## Options

`no-falsy-default-with-optional-prop` supports:

```js
['error', { disallow: ['undefined', 'false', 'null', \"''\", '0'] }]
```

Default:

```js
['error', { disallow: ['undefined', 'false'] }]
```
