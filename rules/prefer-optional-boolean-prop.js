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

function isDefineEmitsCall(node) {
    return (
        node &&
        node.type === 'CallExpression' &&
        node.callee &&
        node.callee.type === 'Identifier' &&
        node.callee.name === 'defineEmits'
    );
}

function getPropNameFromUpdateEventName(eventName) {
    if (typeof eventName !== 'string') return null;
    if (!eventName.startsWith('update:')) return null;

    const propName = eventName.slice('update:'.length);
    return propName || null;
}

function addModelPropNameFromEventName(set, eventName) {
    const propName = getPropNameFromUpdateEventName(eventName);
    if (propName) {
        set.add(propName);
    }
}

function collectModelPropNamesFromTypeNode(typeNode, modelPropNames) {
    if (!typeNode || typeNode.type !== 'TSTypeLiteral') return;

    for (const member of typeNode.members) {
        if (member.type === 'TSCallSignatureDeclaration') {
            const firstParam = member.params && member.params[0];
            if (
                firstParam &&
                firstParam.type === 'Identifier' &&
                firstParam.typeAnnotation &&
                firstParam.typeAnnotation.typeAnnotation &&
                firstParam.typeAnnotation.typeAnnotation.type === 'TSLiteralType' &&
                firstParam.typeAnnotation.typeAnnotation.literal &&
                firstParam.typeAnnotation.typeAnnotation.literal.type === 'Literal' &&
                typeof firstParam.typeAnnotation.typeAnnotation.literal.value === 'string'
            ) {
                addModelPropNameFromEventName(
                    modelPropNames,
                    firstParam.typeAnnotation.typeAnnotation.literal.value
                );
            }
            continue;
        }

        if (member.type === 'TSPropertySignature' && member.key) {
            if (member.key.type === 'Literal' && typeof member.key.value === 'string') {
                addModelPropNameFromEventName(modelPropNames, member.key.value);
            }
        }
    }
}

function collectModelPropNamesFromDefineEmitsCall(node, modelPropNames) {
    if (!isDefineEmitsCall(node)) return;

    const firstArg = node.arguments && node.arguments[0];
    if (firstArg && firstArg.type === 'ArrayExpression') {
        for (const element of firstArg.elements) {
            if (element && element.type === 'Literal' && typeof element.value === 'string') {
                addModelPropNameFromEventName(modelPropNames, element.value);
            }
        }
    }

    if (firstArg && firstArg.type === 'ObjectExpression') {
        for (const prop of firstArg.properties) {
            if (prop.type !== 'Property' || prop.computed || !prop.key) continue;
            if (prop.key.type === 'Literal' && typeof prop.key.value === 'string') {
                addModelPropNameFromEventName(modelPropNames, prop.key.value);
            }
        }
    }

    const typeArgs = node.typeArguments;
    if (typeArgs && typeArgs.params && typeArgs.params.length > 0) {
        collectModelPropNamesFromTypeNode(typeArgs.params[0], modelPropNames);
    }
}

function collectModelPropNamesFromAst(rootNode) {
    const modelPropNames = new Set(['modelValue']);
    const visited = new WeakSet();

    function visit(node) {
        if (!node || typeof node !== 'object') return;
        if (visited.has(node)) return;
        visited.add(node);

        if (node.type === 'CallExpression') {
            collectModelPropNamesFromDefineEmitsCall(node, modelPropNames);
        }

        for (const value of Object.values(node)) {
            if (!value) continue;

            if (Array.isArray(value)) {
                for (const item of value) {
                    if (item && typeof item.type === 'string') {
                        visit(item);
                    }
                }
                continue;
            }

            if (value && typeof value.type === 'string') {
                visit(value);
            }
        }
    }

    visit(rootNode);
    return modelPropNames;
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
            symbol,
        });
    }

    return map;
}

function getInlineTypeLiteralMemberMap(definePropsNode) {
    const typeArgs = definePropsNode.typeArguments;
    if (!typeArgs || !typeArgs.params || typeArgs.params.length === 0) return new Map();

    const firstTypeArg = typeArgs.params[0];
    if (!firstTypeArg || firstTypeArg.type !== 'TSTypeLiteral') return new Map();

    const members = new Map();
    for (const member of firstTypeArg.members) {
        if (member.type !== 'TSPropertySignature') continue;
        if (!member.key || member.computed) continue;

        const name = getPropNameFromKey(member.key);
        if (!name) continue;

        members.set(name, member);
    }

    return members;
}

function buildMarkOptionalFix(member) {
    if (!member || member.type !== 'TSPropertySignature') return null;
    if (member.optional) return null;
    if (!member.key || !member.key.range) return null;

    return (fixer) => fixer.insertTextAfterRange(member.key.range, '?');
}

function buildMarkOptionalFixFromSymbol(symbol, currentTsFileName) {
    if (!symbol) return null;

    const declarations = symbol.getDeclarations() || [];
    for (const declaration of declarations) {
        if (
            !ts.isPropertySignature(declaration) &&
            !ts.isPropertyDeclaration(declaration) &&
            !ts.isParameter(declaration)
        ) {
            continue;
        }

        if (declaration.questionToken) continue;
        if (!declaration.name) continue;

        const sourceFile = declaration.getSourceFile();
        if (!sourceFile || sourceFile.fileName !== currentTsFileName) {
            continue;
        }

        const insertPos = declaration.name.getEnd();
        return (fixer) => fixer.insertTextAfterRange([insertPos, insertPos], '?');
    }

    return null;
}

function getBooleanDefaultsMap(defaultsNode) {
    const map = new Map();

    for (const prop of defaultsNode.properties) {
        if (prop.type !== 'Property') continue;
        if (prop.computed) continue;
        if (prop.kind !== 'init') continue;

        const name = getPropNameFromKey(prop.key);
        if (!name) continue;

        if (prop.value.type === 'Literal' && typeof prop.value.value === 'boolean') {
            map.set(name, prop.value.value);
            continue;
        }

        map.set(name, null);
    }

    return map;
}

const preferOptionalBooleanProp = {
    meta: {
        type: 'suggestion',
        fixable: 'code',
        docs: {
            description:
                'Disallow required boolean props unless they are defaulted to true in withDefaults(...)',
        },
        schema: [
            {
                type: 'object',
                properties: {
                    fixReferencedTypes: { type: 'boolean' },
                },
                additionalProperties: false,
            },
        ],
        messages: {
            requiredBooleanNoDefault:
                'Required boolean prop "{{name}}" should be optional unless it has a `true` default.',
            requiredBooleanFalseDefault:
                'Required boolean prop "{{name}}" must not have a `false` default; make it optional or default to `true`.',
            requiresTypeInfo:
                '@shrpne/vue-extra/prefer-optional-boolean-prop requires type information. Configure @typescript-eslint/parser with parserOptions.project.',
        },
    },

    create(context) {
        const services = context.sourceCode.parserServices;
        const hasTypeInfo = !!(services && services.program && services.esTreeNodeToTSNodeMap);
        const fixReferencedTypes = !!(context.options[0] && context.options[0].fixReferencedTypes);
        const modelPropNames = collectModelPropNamesFromAst(context.sourceCode.ast);

        const programTsNode = hasTypeInfo
            ? services.esTreeNodeToTSNodeMap.get(context.sourceCode.ast)
            : null;
        const currentTsFileName = programTsNode ? programTsNode.getSourceFile().fileName : null;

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

                const inlineMembers = getInlineTypeLiteralMemberMap(firstArg);
                const booleanDefaultsMap = getBooleanDefaultsMap(secondArg);

                for (const [name, metadata] of propMetadataMap.entries()) {
                    if (modelPropNames.has(name)) continue;
                    if (!metadata.isBooleanLike) continue;
                    if (metadata.isOptional) continue;

                    const hasDefault = booleanDefaultsMap.has(name);
                    const defaultValue = hasDefault ? booleanDefaultsMap.get(name) : null;

                    if (defaultValue === true) continue;

                    const member = inlineMembers.get(name);
                    const inlineFix = buildMarkOptionalFix(member);
                    const typeDefinitionFix = fixReferencedTypes && currentTsFileName
                        ? buildMarkOptionalFixFromSymbol(metadata.symbol, currentTsFileName)
                        : null;
                    const fix = inlineFix || typeDefinitionFix || null;

                    context.report({
                        node: member || node,
                        messageId: defaultValue === false
                            ? 'requiredBooleanFalseDefault'
                            : 'requiredBooleanNoDefault',
                        data: { name },
                        fix,
                    });
                }
            },
        };
    },
};

export default preferOptionalBooleanProp;
