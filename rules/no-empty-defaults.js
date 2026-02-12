function isWithDefaultsCall(node) {
    return (
        node &&
        node.type === 'CallExpression' &&
        node.callee &&
        node.callee.type === 'Identifier' &&
        node.callee.name === 'withDefaults'
    );
}

function isEmptyObjectExpression(node) {
    return node && node.type === 'ObjectExpression' && node.properties.length === 0;
}

const noEmptyWithDefaults = {
    meta: {
        type: 'suggestion',
        fixable: 'code',
        docs: {
            description: 'Disallow empty withDefaults(...) wrappers',
        },
        schema: [],
        messages: {
            noEmptyWithDefaults:
                '`withDefaults` with an empty defaults object is redundant. Use `defineProps(...)` directly.',
        },
    },

    create(context) {
        return {
            CallExpression(node) {
                if (!isWithDefaultsCall(node)) return;
                if (node.arguments.length < 2) return;

                const [firstArg, secondArg] = node.arguments;
                if (!isEmptyObjectExpression(secondArg)) return;

                context.report({
                    node,
                    messageId: 'noEmptyWithDefaults',
                    fix: (fixer) => fixer.replaceText(node, context.sourceCode.getText(firstArg)),
                });
            },
        };
    },
};

export default noEmptyWithDefaults;
