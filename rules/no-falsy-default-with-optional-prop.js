import ts from 'typescript';

/**
 * Default disallowed values.
 * Note: user asked for undefined and false; null is included by default because it’s also commonly “falsy default”.
 */
const DEFAULT_DISALLOW = ['undefined', 'false'];

function getPropNameFromKey(key) {
    if (!key) return null;
    if (key.type === 'Identifier') return key.name;
    if (key.type === 'Literal' && typeof key.value === 'string') return key.value;
    return null;
}

function isDisallowedValue(node, disallowSet) {
    // false / null / 0 / "" are Literals in ESTree (with @typescript-eslint/parser)
    if (node.type === 'Literal') {
        if (node.value === false && disallowSet.has('false')) return true;
        if (node.value === null && disallowSet.has('null')) return true;
        if (node.value === 0 && disallowSet.has('0')) return true;
        if (node.value === '' && disallowSet.has("''")) return true;
        // NOTE: `undefined` is not a Literal in ESTree
        return false;
    }

    // `undefined`
    if (node.type === 'Identifier' && node.name === 'undefined' && disallowSet.has('undefined')) {
        return true;
    }

    // `void 0`
    if (
        node.type === 'UnaryExpression' &&
        node.operator === 'void' &&
        disallowSet.has('undefined')
    ) {
        return true;
    }

    // empty template literal: `` (rare but possible)
    if (
        node.type === 'TemplateLiteral' &&
        node.expressions.length === 0 &&
        node.quasis.length === 1 &&
        node.quasis[0].value.raw === '' &&
        disallowSet.has("''")
    ) {
        return true;
    }

    return false;
}

function isDefinePropsCall(node) {
    return (
        node &&
        node.type === 'CallExpression' &&
        node.callee &&
        node.callee.type === 'Identifier' &&
        node.callee.name === 'defineProps'
    );
}

function isWithDefaultsCall(node) {
    return (
        node &&
        node.type === 'CallExpression' &&
        node.callee &&
        node.callee.type === 'Identifier' &&
        node.callee.name === 'withDefaults'
    );
}

function expandRemovalToWholeLine(sourceCode, start, end) {
    const text = sourceCode.text;

    let lineStart = start;
    while (lineStart > 0 && text[lineStart - 1] !== '\n' && text[lineStart - 1] !== '\r') {
        lineStart -= 1;
    }

    const prefix = text.slice(lineStart, start);
    if (!/^[ \t]*$/.test(prefix)) {
        return [start, end];
    }

    let lineEnd = end;
    while (lineEnd < text.length && text[lineEnd] !== '\n' && text[lineEnd] !== '\r') {
        lineEnd += 1;
    }

    const suffix = text.slice(end, lineEnd);
    if (!/^[ \t]*$/.test(suffix)) {
        return [start, end];
    }

    if (lineEnd < text.length) {
        if (text[lineEnd] === '\r' && text[lineEnd + 1] === '\n') {
            lineEnd += 2;
        } else {
            lineEnd += 1;
        }
    }

    return [lineStart, lineEnd];
}

function buildRemovePropertyFix(sourceCode, prop) {
    const parent = prop.parent;
    if (!parent || parent.type !== 'ObjectExpression') {
        return null;
    }

    const index = parent.properties.indexOf(prop);
    if (index === -1) {
        return null;
    }

    const tokenAfterProp = sourceCode.getTokenAfter(prop);
    const tokenBeforeProp = sourceCode.getTokenBefore(prop);

    const hasNext = index < parent.properties.length - 1;
    if (hasNext) {
        if (!tokenAfterProp || tokenAfterProp.value !== ',') {
            return null;
        }

        return (fixer) => {
            const [start, end] = expandRemovalToWholeLine(
                sourceCode,
                prop.range[0],
                tokenAfterProp.range[1]
            );
            return fixer.removeRange([start, end]);
        };
    }

    const hasPrev = index > 0;
    if (hasPrev) {
        if (!tokenBeforeProp || tokenBeforeProp.value !== ',') {
            return null;
        }

        return (fixer) => fixer.removeRange([tokenBeforeProp.range[0], prop.range[1]]);
    }

    if (parent.properties.length === 1) {
        return (fixer) => fixer.replaceText(parent, '{}');
    }

    if (tokenAfterProp && tokenAfterProp.value === ',') {
        return (fixer) => {
            const [start, end] = expandRemovalToWholeLine(
                sourceCode,
                prop.range[0],
                tokenAfterProp.range[1]
            );
            return fixer.removeRange([start, end]);
        };
    }

    return (fixer) => fixer.remove(prop);
}

function getLineIndent(text, index) {
    let lineStart = index;
    while (lineStart > 0 && text[lineStart - 1] !== '\n' && text[lineStart - 1] !== '\r') {
        lineStart -= 1;
    }

    let cursor = lineStart;
    while (cursor < text.length && (text[cursor] === ' ' || text[cursor] === '\t')) {
        cursor += 1;
    }

    return text.slice(lineStart, cursor);
}

function buildReplaceObjectWithoutPropertiesFix(sourceCode, objectNode, propsToRemove) {
    if (!objectNode || objectNode.type !== 'ObjectExpression') return null;
    if (!propsToRemove || propsToRemove.size === 0) return null;

    const remaining = objectNode.properties.filter((prop) => !propsToRemove.has(prop));
    if (remaining.length === objectNode.properties.length) return null;

    if (remaining.length === 0) {
        return (fixer) => fixer.replaceText(objectNode, '{}');
    }

    const objectText = sourceCode.getText(objectNode);
    const isMultiline = objectText.includes('\n') || objectText.includes('\r');

    if (!isMultiline) {
        const content = remaining.map((prop) => sourceCode.getText(prop)).join(', ');
        return (fixer) => fixer.replaceText(objectNode, `{ ${content} }`);
    }

    const fullText = sourceCode.text;
    const objectIndent = getLineIndent(fullText, objectNode.range[0]);
    const propertyIndent = getLineIndent(fullText, remaining[0].range[0]) || `${objectIndent}    `;
    const lines = remaining.map((prop) => `${propertyIndent}${sourceCode.getText(prop)},`);
    const replacement = `{\n${lines.join('\n')}\n${objectIndent}}`;

    return (fixer) => fixer.replaceText(objectNode, replacement);
}

/**
 * Extract optional prop names from the TS type behind defineProps<...>().
 * This uses the TS type checker so it can follow type aliases/interfaces.
 */
function getOptionalPropNamesFromDefineProps(context, definePropsNode) {
    const services = context.sourceCode.parserServices;
    if (!services || !services.program || !services.esTreeNodeToTSNodeMap) return null;

    const checker = services.program.getTypeChecker();

    // Map the ESTree node to TS node
    const tsNode = services.esTreeNodeToTSNodeMap.get(definePropsNode);
    if (!tsNode) return null;

    // defineProps<Props>() has typeArguments on the TS CallExpression node:
    // tsNode.typeArguments?.[0]
    const typeArg = tsNode.typeArguments && tsNode.typeArguments[0];
    if (!typeArg) return null;

    const type = checker.getTypeFromTypeNode(typeArg);
    if (!type) return null;

    const optional = new Set();

    // Get properties of the type (handles interfaces, type aliases, intersections, etc.)
    for (const sym of type.getProperties()) {
        const name = sym.getName();

        // Heuristic 1: SymbolFlags.Optional
        if ((sym.getFlags() & ts.SymbolFlags.Optional) !== 0) {
            optional.add(name);
            continue;
        }

        // Heuristic 2: inspect declarations for questionToken
        const decls = sym.getDeclarations() || [];
        for (const decl of decls) {
            if (
                ts.isPropertySignature(decl) ||
                ts.isPropertyDeclaration(decl) ||
                ts.isParameter(decl)
            ) {
                if (decl.questionToken) {
                    optional.add(name);
                    break;
                }
            }
        }
    }

    return optional;
}

const rule = {
    meta: {
        type: 'problem',
        fixable: 'code',
        docs: {
            description:
                'Disallow disallowed (falsy) defaults for optional props in withDefaults(defineProps<...>(), { ... })',
        },
        schema: [
            {
                type: 'object',
                properties: {
                    disallow: {
                        type: 'array',
                        items: {
                            type: 'string',
                            enum: ['undefined', 'false', 'null', "''", '0'],
                        },
                    },
                },
                additionalProperties: false,
            },
        ],
        messages: {
            disallowedDefault:
                'Optional prop "{{name}}" should not be defaulted to {{value}}. It\'s considered redundant.',
            requiresTypeInfo:
                '@shrpne/vue-extra/no-falsy-default-with-optional-prop requires type information. Configure @typescript-eslint/parser with parserOptions.project.',
        },
    },

    create(context) {
        const services = context.sourceCode.parserServices;
        const hasTypeInfo = !!(services && services.program && services.esTreeNodeToTSNodeMap);

        const disallow = new Set(
            (context.options[0] && context.options[0].disallow) || DEFAULT_DISALLOW
        );

        function formatValue(node) {
            if (node.type === 'Identifier' && node.name === 'undefined') return '`undefined`';
            if (node.type === 'UnaryExpression' && node.operator === 'void') return '`undefined` (via `void`)';
            if (node.type === 'Literal') {
                if (node.value === false) return '`false`';
                if (node.value === null) return '`null`';
                if (node.value === 0) return '`0`';
                if (node.value === '') return "empty string (`''`)";
            }
            if (node.type === 'TemplateLiteral') return "empty string (``)";
            return 'a disallowed value';
        }

        return {
            CallExpression(node) {
                if (!isWithDefaultsCall(node)) return;
                if (node.arguments.length < 2) return;

                const [firstArg, secondArg] = node.arguments;

                // withDefaults(defineProps<...>(), { ... })
                if (!isDefinePropsCall(firstArg)) return;
                if (!secondArg || secondArg.type !== 'ObjectExpression') return;

                if (!hasTypeInfo) {
                    // Only report once per file at the first match; simplest approach is to report here.
                    context.report({ node, messageId: 'requiresTypeInfo' });
                    return;
                }

                const optionalProps = getOptionalPropNamesFromDefineProps(context, firstArg);
                if (!optionalProps) return;

                const violations = [];
                for (const prop of secondArg.properties) {
                    if (prop.type !== 'Property') continue;
                    if (prop.computed) continue; // ignore computed keys
                    if (prop.kind !== 'init') continue;

                    const name = getPropNameFromKey(prop.key);
                    if (!name) continue;

                    // Only enforce for optional props
                    if (!optionalProps.has(name)) continue;

                    // If the default value is disallowed, report
                    if (isDisallowedValue(prop.value, disallow)) {
                        violations.push({ prop, name });
                    }
                }

                if (violations.length === 0) return;

                const allPropsToRemove = new Set(violations.map((violation) => violation.prop));
                const sharedFix = buildReplaceObjectWithoutPropertiesFix(
                    context.sourceCode,
                    secondArg,
                    allPropsToRemove
                );

                for (const violation of violations) {
                    const fix = violations.length > 1
                        ? sharedFix
                        : buildRemovePropertyFix(context.sourceCode, violation.prop);
                    context.report({
                        node: violation.prop.value,
                        messageId: 'disallowedDefault',
                        data: { name: violation.name, value: formatValue(violation.prop.value) },
                        fix,
                    });
                }
            },
        };
    },
};

export default rule;
