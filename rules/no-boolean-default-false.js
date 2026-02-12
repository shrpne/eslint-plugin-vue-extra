import ts from 'typescript';

function getPropNameFromKey(key) {
    if (!key) return null;
    if (key.type === 'Identifier') return key.name;
    if (key.type === 'Literal' && typeof key.value === 'string') return key.value;
    return null;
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

function isDefinePropsCall(node) {
    return (
        node &&
        node.type === 'CallExpression' &&
        node.callee &&
        node.callee.type === 'Identifier' &&
        node.callee.name === 'defineProps'
    );
}

function isFalseLiteral(node) {
    return node && node.type === 'Literal' && node.value === false;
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

        return (fixer) => fixer.removeRange([prop.range[0], tokenAfterProp.range[1]]);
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
        return (fixer) => fixer.removeRange([prop.range[0], tokenAfterProp.range[1]]);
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

function isBooleanLikeType(type) {
    if (!type) return false;

    if ((type.flags & ts.TypeFlags.BooleanLike) !== 0) return true;

    if ((type.flags & ts.TypeFlags.Union) !== 0 && type.types) {
        return type.types.some((part) => (part.flags & ts.TypeFlags.BooleanLike) !== 0);
    }

    return false;
}

function getOptionalFlag(symbol) {
    if ((symbol.getFlags() & ts.SymbolFlags.Optional) !== 0) {
        return true;
    }

    const declarations = symbol.getDeclarations() || [];
    for (const declaration of declarations) {
        if (
            ts.isPropertySignature(declaration) ||
            ts.isPropertyDeclaration(declaration) ||
            ts.isParameter(declaration)
        ) {
            if (declaration.questionToken) {
                return true;
            }
        }
    }

    return false;
}

function getPropMetadataFromDefineProps(context, definePropsNode) {
    const services = context.sourceCode.parserServices;
    if (!services || !services.program || !services.esTreeNodeToTSNodeMap) return null;

    const checker = services.program.getTypeChecker();
    const tsNode = services.esTreeNodeToTSNodeMap.get(definePropsNode);
    if (!tsNode) return null;

    const typeArg = tsNode.typeArguments && tsNode.typeArguments[0];
    if (!typeArg) return null;

    const type = checker.getTypeFromTypeNode(typeArg);
    if (!type) return null;

    const map = new Map();
    for (const symbol of type.getProperties()) {
        const name = symbol.getName();
        const propType = checker.getTypeOfSymbolAtLocation(symbol, typeArg);

        map.set(name, {
            isBooleanLike: isBooleanLikeType(propType),
            isOptional: getOptionalFlag(symbol),
        });
    }

    return map;
}

const rule = {
    meta: {
        type: 'suggestion',
        fixable: 'code',
        docs: {
            description:
                'Disallow `false` defaults for boolean props in withDefaults(defineProps<...>(), { ... })',
        },
        schema: [],
        messages: {
            noFalseDefault:
                'Boolean prop "{{name}}" should not default to `false`; this default is redundant.',
            requiresTypeInfo:
                '@shrpne/vue-extra/no-boolean-default-false requires type information. Configure @typescript-eslint/parser with parserOptions.project.',
        },
    },

    create(context) {
        const services = context.sourceCode.parserServices;
        const hasTypeInfo = !!(services && services.program && services.esTreeNodeToTSNodeMap);

        return {
            CallExpression(node) {
                if (!isWithDefaultsCall(node)) return;
                if (node.arguments.length < 2) return;

                const [firstArg, secondArg] = node.arguments;
                if (!isDefinePropsCall(firstArg)) return;
                if (!secondArg || secondArg.type !== 'ObjectExpression') return;

                if (!hasTypeInfo) {
                    context.report({ node, messageId: 'requiresTypeInfo' });
                    return;
                }

                const propMetadataMap = getPropMetadataFromDefineProps(context, firstArg);
                if (!propMetadataMap) return;

                const violations = [];
                for (const prop of secondArg.properties) {
                    if (prop.type !== 'Property') continue;
                    if (prop.computed) continue;
                    if (prop.kind !== 'init') continue;
                    if (!isFalseLiteral(prop.value)) continue;

                    const name = getPropNameFromKey(prop.key);
                    if (!name) continue;

                    const metadata = propMetadataMap.get(name);
                    if (!metadata || !metadata.isBooleanLike) continue;

                    violations.push({ prop, name });
                }

                if (violations.length === 0) return;

                const allPropsToRemove = new Set(violations.map((violation) => violation.prop));
                const sharedFix = buildReplaceObjectWithoutPropertiesFix(
                    context.sourceCode,
                    secondArg,
                    allPropsToRemove
                );

                for (const violation of violations) {
                    const removeFix = violations.length > 1
                        ? sharedFix
                        : buildRemovePropertyFix(context.sourceCode, violation.prop);
                    context.report({
                        node: violation.prop.value,
                        messageId: 'noFalseDefault',
                        data: { name: violation.name },
                        fix: removeFix || null,
                    });
                }
            },
        };
    },
};

export default rule;
