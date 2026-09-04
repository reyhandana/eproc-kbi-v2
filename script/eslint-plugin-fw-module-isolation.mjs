/**
 * ESLint plugin — boundary isolasi apps/mod (01-core §1).
 * Hanya aturan isolasi; bukan style/a11y Vue.
 */
import {
    MOD_ROOT,
    crossModuleImportMessage,
    foreignModuleCallMessage,
    isCrossModuleImportViolation,
    listModuleDirs,
    ownerFromFile,
    resolveImportOwner,
} from './fw-module-isolation-lib.mjs';

const moduleDirs = listModuleDirs(MOD_ROOT);

/** Ambil string literal dari node Literal / TemplateLiteral tanpa expression. */
function literalString(node) {
    if (!node) {
        return null;
    }
    if (node.type === 'Literal' && typeof node.value === 'string') {
        return node.value;
    }
    if (node.type === 'TemplateLiteral' && node.expressions.length === 0 && node.quasis.length === 1) {
        return node.quasis[0].value.cooked ?? node.quasis[0].value.raw;
    }
    return null;
}

/** Cek satu specifier impor. */
function checkSpecifier(context, sourceNode, owner) {
    const spec = literalString(sourceNode);
    if (spec == null) {
        return;
    }
    const target = resolveImportOwner(spec, context.filename, moduleDirs, MOD_ROOT);
    if (!isCrossModuleImportViolation(owner, target)) {
        return;
    }
    context.report({
        node: sourceNode,
        message: crossModuleImportMessage(owner, target, spec),
    });
}

const plugin = {
    meta: {
        name: 'fw-module-isolation',
        version: '1.0.0',
    },
    rules: {
        'no-cross-module-import': {
            meta: {
                type: 'problem',
                docs: {
                    description: 'Larang impor lintas folder modul fitur / _shared → fitur',
                },
                schema: [],
                messages: {},
            },
            create(context) {
                const owner = ownerFromFile(context.filename, moduleDirs, MOD_ROOT);
                if (!owner) {
                    return {};
                }

                return {
                    ImportDeclaration(node) {
                        if (node.source) {
                            checkSpecifier(context, node.source, owner);
                        }
                    },
                    ExportNamedDeclaration(node) {
                        if (node.source) {
                            checkSpecifier(context, node.source, owner);
                        }
                    },
                    ExportAllDeclaration(node) {
                        if (node.source) {
                            checkSpecifier(context, node.source, owner);
                        }
                    },
                    ImportExpression(node) {
                        checkSpecifier(context, node.source, owner);
                    },
                };
            },
        },
        'no-foreign-module-call': {
            meta: {
                type: 'problem',
                docs: {
                    description: "Larang module('modul-lain') di Vue folder modul",
                },
                schema: [],
            },
            create(context) {
                if (!context.filename.endsWith('.vue')) {
                    return {};
                }
                const owner = ownerFromFile(context.filename, moduleDirs, MOD_ROOT);
                if (!owner || owner === '_shared') {
                    return {};
                }

                return {
                    CallExpression(node) {
                        if (node.callee.type !== 'Identifier' || node.callee.name !== 'module') {
                            return;
                        }
                        if (node.arguments.length === 0) {
                            return;
                        }
                        const mid = literalString(node.arguments[0]);
                        if (mid == null || mid === owner) {
                            return;
                        }
                        context.report({
                            node: node.arguments[0],
                            message: foreignModuleCallMessage(owner, mid),
                        });
                    },
                };
            },
        },
    },
};

export default plugin;
