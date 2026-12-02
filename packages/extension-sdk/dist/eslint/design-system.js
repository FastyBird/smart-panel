"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.designSystemRuleLevels = exports.designSystemPlugin = exports.designSystemRules = void 0;
const core_1 = require("@unocss/core");
const deprecated_classes_1 = require("./deprecated-classes");
const THEME_COLOURS = '(?:primary|success|warning|danger|info|brand)';
const GRAY_UTILITY = /(?:^|[:(!])(?:text|bg|border(?:-[trblxyse])?|fill|stroke|ring(?:-offset)?|divide|outline|placeholder|from|via|to|decoration|caret|accent|shadow)-gray-\d+/;
const THEME_OPACITY = new RegExp(`(?:^|[:(!])(?:bg|text|border|fill)-${THEME_COLOURS}\\/\\d+`);
const LEGACY_BREAKPOINT = /(?:^|[:(!])(?:md|lg|xl):/;
const HEX_COLOUR = /(?<![\w&/#-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;
const bareClass = (token) => {
    const withoutGroup = token.replace(/[()]/g, '');
    const withoutVariants = withoutGroup.slice(withoutGroup.lastIndexOf(':') + 1);
    return withoutVariants.replace(/^!|!$/g, '');
};
const splitClasses = (value) => (0, core_1.expandVariantGroup)(value)
    .split(/\s+/)
    .filter((token) => token.length > 0);
const collectExpressionClasses = (node, found, owner) => {
    if (node === null || typeof node !== 'object') {
        return;
    }
    const current = node;
    switch (current.type) {
        case 'Literal':
            if (typeof current.value === 'string') {
                splitClasses(current.value).forEach((token) => found.push({ token, node: current }));
            }
            return;
        case 'TemplateLiteral':
            collectConcatenation(current, found, owner);
            return;
        case 'ArrayExpression':
            for (const element of current.elements) {
                if (element?.type === 'SpreadElement') {
                    const operand = unwrapTypeScript(element.argument ?? null);
                    if (operand?.type === 'ArrayExpression') {
                        collectExpressionClasses(operand, found, owner);
                    }
                    continue;
                }
                collectExpressionClasses(element, found, owner);
            }
            return;
        case 'ObjectExpression': {
            const keys = new Map();
            resolveObjectKeys(current, keys, found, owner);
            keys.forEach((key, name) => {
                if (key) {
                    splitClasses(name).forEach((token) => found.push({ token, node: key }));
                }
            });
            return;
        }
        case 'ConditionalExpression':
            collectExpressionClasses(current.consequent, found, owner);
            collectExpressionClasses(current.alternate, found, owner);
            return;
        case 'LogicalExpression':
            if (current.operator !== '&&') {
                collectExpressionClasses(current.left, found, owner);
            }
            collectExpressionClasses(current.right, found, owner);
            return;
        case 'BinaryExpression':
            if (current.operator === '+') {
                collectConcatenation(current, found, owner);
            }
            return;
        case 'TSAsExpression':
        case 'TSSatisfiesExpression':
        case 'TSNonNullExpression':
            collectExpressionClasses(current.argument ?? current.expression, found, owner);
            return;
        default:
            return;
    }
};
const resolveObjectKeys = (object, keys, found, owner) => {
    for (const property of object.properties) {
        if (property.type === 'SpreadElement') {
            const operand = unwrapTypeScript(property.argument ?? null);
            if (operand?.type === 'ObjectExpression') {
                resolveObjectKeys(operand, keys, found, owner);
            }
            continue;
        }
        const key = property.key;
        const value = unwrapTypeScript(property.value ?? null);
        const name = property.computed === true ? staticComputedName(key) : key.type === 'Identifier' ? key.name : key.value;
        if (property.computed === true && name === null) {
            if (!(value?.type === 'Literal' && !value.value)) {
                collectStringClasses(key, found, owner);
            }
            continue;
        }
        if (typeof name !== 'string' && typeof name !== 'number') {
            continue;
        }
        keys.delete(String(name));
        keys.set(String(name), value?.type === 'Literal' && !value.value ? null : key);
    }
};
const unwrapTypeScript = (node) => {
    let current = node;
    while (current?.type === 'TSAsExpression' ||
        current?.type === 'TSSatisfiesExpression' ||
        current?.type === 'TSNonNullExpression') {
        current = current.expression;
    }
    return current;
};
const staticComputedName = (wrapped) => {
    const key = unwrapTypeScript(wrapped);
    if (key.type === 'Literal' && (typeof key.value === 'string' || typeof key.value === 'number')) {
        return String(key.value);
    }
    if (key.type === 'ArrayExpression') {
        return staticArrayText(key);
    }
    if (key.type === 'TemplateLiteral' || (key.type === 'BinaryExpression' && key.operator === '+')) {
        const parts = concatenationParts(key);
        return parts.every((part) => 'text' in part)
            ? parts.map((part) => ('text' in part ? part.text : '')).join('')
            : null;
    }
    return null;
};
const staticArrayText = (node) => {
    const elements = node.elements;
    return elements.every((element) => element?.type === 'Literal' && typeof element.value === 'string')
        ? elements.map((element) => element.value).join(',')
        : null;
};
const collectStringClasses = (node, found, owner) => {
    const current = node;
    switch (current?.type) {
        case 'Literal':
            if (typeof current.value === 'string') {
                splitClasses(current.value).forEach((token) => found.push({ token, node: current }));
            }
            return;
        case 'TemplateLiteral':
            collectConcatenation(current, found, owner);
            return;
        case 'ArrayExpression': {
            const arrayText = staticArrayText(current);
            if (arrayText !== null) {
                splitClasses(arrayText).forEach((token) => found.push({ token, node: current }));
            }
            return;
        }
        case 'BinaryExpression':
            if (current.operator === '+') {
                collectConcatenation(current, found, owner);
            }
            return;
        case 'ConditionalExpression':
            collectStringClasses(current.consequent, found, owner);
            collectStringClasses(current.alternate, found, owner);
            return;
        case 'LogicalExpression':
            if (current.operator !== '&&') {
                collectStringClasses(current.left, found, owner);
            }
            collectStringClasses(current.right, found, owner);
            return;
        case 'TSAsExpression':
        case 'TSSatisfiesExpression':
        case 'TSNonNullExpression':
            collectStringClasses(current.expression, found, owner);
            return;
        default:
            return;
    }
};
const concatenationParts = (node) => {
    const current = unwrapTypeScript(node);
    if (current?.type === 'BinaryExpression' && current.operator === '+') {
        return [...concatenationParts(current.left), ...concatenationParts(current.right)];
    }
    if (current?.type === 'Literal' && typeof current.value === 'string') {
        return [{ text: current.value, node: current }];
    }
    const arrayText = current?.type === 'ArrayExpression' ? staticArrayText(current) : null;
    if (current && arrayText !== null) {
        return [{ text: arrayText, node: current }];
    }
    if (current?.type === 'TemplateLiteral') {
        const quasis = current.quasis;
        const expressions = current.expressions;
        return quasis.flatMap((quasi, index) => {
            const text = quasi.value?.cooked ?? '';
            const parts = [{ text, node: null }];
            if (index < expressions.length) {
                parts.push(...concatenationParts(expressions[index]));
            }
            return parts;
        });
    }
    return [{ dynamic: node }];
};
const collectConcatenation = (node, found, owner) => {
    const merged = [];
    for (const part of concatenationParts(node).filter((item) => !('text' in item) || item.text !== '')) {
        const previous = merged[merged.length - 1];
        if ('text' in part && previous && 'text' in previous) {
            merged[merged.length - 1] = { text: previous.text + part.text, node: null };
        }
        else {
            merged.push(part);
        }
    }
    merged.forEach((part, index) => {
        const previous = merged[index - 1];
        const next = merged[index + 1];
        if ('dynamic' in part) {
            const openBefore = previous !== undefined && (!('text' in previous) || !/\s$/.test(previous.text));
            const openAfter = next !== undefined && (!('text' in next) || !/^\s/.test(next.text));
            if (!openBefore && !openAfter) {
                collectStringClasses(part.dynamic, found, owner);
            }
            return;
        }
        const tokens = splitClasses(part.text);
        if (previous !== undefined && !/^\s/.test(part.text)) {
            tokens.shift();
        }
        if (next !== undefined && !/\s$/.test(part.text)) {
            tokens.pop();
        }
        tokens.forEach((token) => found.push({ token, node: part.node ?? owner }));
    });
};
const isClassAttributeName = (name) => name === 'class' || name.endsWith('-class') || name.endsWith('Class');
const attributeClasses = (attribute) => {
    const found = [];
    if (attribute.directive === true) {
        const key = attribute.key;
        if (key.name?.name !== 'bind' ||
            key.argument?.type !== 'VIdentifier' ||
            !isClassAttributeName(key.argument.name ?? '')) {
            return found;
        }
        const value = attribute.value;
        collectExpressionClasses(value?.expression, found, attribute);
        return found;
    }
    const key = attribute.key;
    const value = attribute.value;
    if (!isClassAttributeName(key.name ?? '') || !value || typeof value.value !== 'string') {
        return found;
    }
    splitClasses(value.value).forEach((token) => found.push({ token, node: value }));
    return found;
};
const templateVisitor = (context, visitor) => {
    const services = context.sourceCode.parserServices;
    if (typeof services?.defineTemplateBodyVisitor !== 'function') {
        return {};
    }
    return services.defineTemplateBodyVisitor(visitor);
};
const classRule = (description, messages, check) => ({
    meta: {
        type: 'suggestion',
        docs: {
            description,
            url: 'https://github.com/FastyBird/smart-panel/blob/main/docs/admin-ui-design-spec.md#3-unocss-and-lint',
        },
        schema: [],
        messages,
    },
    create: (context) => templateVisitor(context, {
        VAttribute(attribute) {
            for (const { token, node } of attributeClasses(attribute)) {
                const problem = check(token);
                if (problem) {
                    context.report({ loc: node.loc, messageId: problem.messageId, data: { token, ...problem.data } });
                }
            }
        },
    }),
});
const noGrayUtilities = classRule('Disallow gray-* utilities; use the theme text, fill and border shortcuts', {
    gray: '`{{token}}` uses the gray palette. Use a theme shortcut such as text-default, text-secondary, bg-fill or border-light.',
}, (token) => GRAY_UTILITY.test(token) && !Object.prototype.hasOwnProperty.call(deprecated_classes_1.DEPRECATED_CLASSES, bareClass(token))
    ? { messageId: 'gray' }
    : null);
const noThemeOpacity = classRule('Disallow opacity modifiers on theme colours; they render solid', {
    opacity: '`{{token}}` renders solid: theme colours are CSS variables. Use a *-soft shortcut such as bg-primary-soft.',
}, (token) => (THEME_OPACITY.test(token) ? { messageId: 'opacity' } : null));
const noDeprecatedClasses = classRule('Disallow the classes listed in DEPRECATED_CLASSES', { deprecated: '`{{token}}` is deprecated. Use `{{replacement}}`.' }, (token) => {
    const name = bareClass(token);
    const replacement = Object.prototype.hasOwnProperty.call(deprecated_classes_1.DEPRECATED_CLASSES, name)
        ? deprecated_classes_1.DEPRECATED_CLASSES[name]
        : undefined;
    return replacement ? { messageId: 'deprecated', data: { replacement } } : null;
});
const noLegacyBreakpoints = classRule('Disallow the md, lg and xl breakpoints in layout classes; use the size classes', { breakpoint: '`{{token}}` uses a Bootstrap breakpoint. Use the size classes tp, tl, dt or wd.' }, (token) => (LEGACY_BREAKPOINT.test(token) ? { messageId: 'breakpoint' } : null));
const noPrimaryBodyText = {
    meta: {
        type: 'suggestion',
        docs: { description: 'Disallow text-primary on paragraphs; body text is text-default or text-regular' },
        schema: [],
        messages: {
            body: '`text-primary` is the blue accent, not body text. Use text-default or text-regular, or text-link for a link.',
        },
    },
    create: (context) => templateVisitor(context, {
        'VElement[rawName="p"] > VStartTag > VAttribute'(attribute) {
            for (const { token, node } of attributeClasses(attribute)) {
                if (bareClass(token) === 'text-primary') {
                    context.report({ loc: node.loc, messageId: 'body' });
                }
            }
        },
    }),
};
const noCardShadow = {
    meta: {
        type: 'suggestion',
        docs: { description: 'Disallow shadow="hover" and shadow="always" on el-card; cards are flat' },
        schema: [],
        messages: {
            shadow: 'Cards are flat. Remove `shadow="{{value}}"` (the theme renders every card with shadow="never").',
        },
    },
    create: (context) => templateVisitor(context, {
        VAttribute(attribute) {
            const element = attribute.parent?.parent;
            if (!element?.rawName || !['el-card', 'ElCard'].includes(element.rawName)) {
                return;
            }
            let value;
            if (attribute.directive === true) {
                const key = attribute.key;
                const expression = attribute.value?.expression;
                if (key.name?.name === 'bind' &&
                    key.argument?.name === 'shadow' &&
                    expression?.type === 'Literal' &&
                    typeof expression.value === 'string') {
                    value = expression.value;
                }
            }
            else if (attribute.key.name === 'shadow') {
                value = attribute.value?.value;
            }
            if (value === 'hover' || value === 'always') {
                context.report({ loc: attribute.loc, messageId: 'shadow', data: { value } });
            }
        },
    }),
};
const documentFragment = (context) => context.sourceCode.parserServices?.getDocumentFragment?.() ?? null;
const styleBlocks = (context) => (documentFragment(context)?.children ?? [])
    .filter((child) => child.type === 'VElement' && child.name === 'style' && child.startTag && child.endTag)
    .map((child) => {
    const lang = child.startTag?.attributes?.find((attribute) => attribute.directive !== true && attribute.key?.name === 'lang')?.value?.value;
    return {
        start: child.startTag.range[1],
        end: child.endTag.range[0],
        lineComments: typeof lang === 'string' && ['scss', 'sass', 'less', 'styl', 'stylus'].includes(lang.toLowerCase()),
        indented: typeof lang === 'string' && ['sass', 'styl', 'stylus'].includes(lang.toLowerCase()),
    };
});
const indentedCommentEnd = (chars, index) => {
    const lineStart = chars.lastIndexOf('\n', index - 1) + 1;
    const prefix = chars.slice(lineStart, index).join('');
    if (!/^\s*$/.test(prefix)) {
        return null;
    }
    let close = chars.indexOf('\n', index);
    while (close !== -1) {
        const next = chars.indexOf('\n', close + 1);
        const line = chars.slice(close + 1, next === -1 ? chars.length : next).join('');
        const indent = /^\s*/.exec(line)?.[0].length ?? 0;
        if (line.trim() !== '' && indent <= prefix.length) {
            break;
        }
        close = next;
    }
    return close === -1 ? chars.length : close;
};
const cssCode = (text, block) => {
    const chars = text.slice(block.start, block.end).split('');
    const blank = (from, to) => {
        for (let index = from; index < to; index++) {
            if (chars[index] !== '\n') {
                chars[index] = ' ';
            }
        }
    };
    let index = 0;
    while (index < chars.length) {
        const char = chars[index];
        const rest = (length) => chars.slice(index, index + length).join('');
        if (char === '"' || char === "'") {
            let stop = index + 1;
            while (stop < chars.length && chars[stop] !== char && chars[stop] !== '\n') {
                stop += chars[stop] === '\\' ? 2 : 1;
            }
            blank(index, Math.min(stop + 1, chars.length));
            index = stop + 1;
        }
        else if (rest(2) === '/*') {
            const close = chars.join('').indexOf('*/', index + 2);
            let stop = close === -1 ? chars.length : close + 2;
            const indentedEnd = block.indented ? indentedCommentEnd(chars, index) : null;
            if (indentedEnd !== null && indentedEnd < stop) {
                stop = indentedEnd;
            }
            blank(index, stop);
            index = stop;
        }
        else if (block.lineComments && rest(2) === '//') {
            const close = chars.indexOf('\n', index);
            const stop = (block.indented ? indentedCommentEnd(chars, index) : null) ?? (close === -1 ? chars.length : close);
            blank(index, stop);
            index = stop;
        }
        else if (rest(2) === '#{') {
            let depth = 0;
            let stop = index + 1;
            for (; stop < chars.length; stop++) {
                if (chars[stop] === '"' || chars[stop] === "'") {
                    const quote = chars[stop];
                    for (stop++; stop < chars.length && chars[stop] !== quote; stop++) {
                        if (chars[stop] === '\\') {
                            stop++;
                        }
                    }
                }
                else if (chars[stop] === '{') {
                    depth += 1;
                }
                else if (chars[stop] === '}') {
                    depth -= 1;
                    if (depth === 0) {
                        break;
                    }
                }
            }
            chars[index + 1] = '(';
            if (stop < chars.length) {
                chars[stop] = ')';
            }
            index += 2;
        }
        else if (/^url\(/i.test(rest(4)) && !/[\w-]/.test(chars[index - 1] ?? '')) {
            let open = index + 4;
            while (open < chars.length && /\s/.test(chars[open] ?? '')) {
                open++;
            }
            if (chars[open] === '"' || chars[open] === "'") {
                index = open;
            }
            else {
                let stop = open;
                while (stop < chars.length && chars[stop] !== ')') {
                    stop += chars[stop] === '\\' ? 2 : 1;
                }
                stop = Math.min(stop, chars.length);
                blank(open, stop);
                index = stop + 1;
            }
        }
        else {
            index++;
        }
    }
    return chars.join('');
};
const SELECTOR_AT_RULES = ['extend', 'at-root', 'scope'];
const insideSelectorFunction = (prelude) => {
    const lower = prelude.toLowerCase();
    for (let open = lower.indexOf('selector('); open !== -1; open = lower.indexOf('selector(', open + 1)) {
        let depth = 0;
        for (const char of lower.slice(open + 'selector'.length)) {
            if (char === '(') {
                depth += 1;
            }
            else if (char === ')') {
                depth -= 1;
                if (depth === 0) {
                    break;
                }
            }
        }
        if (depth > 0) {
            return true;
        }
    }
    return false;
};
const indentedStatementStart = (before) => {
    let depth = 0;
    let start = 0;
    for (let index = 0; index < before.length; index++) {
        const char = before[index];
        if (char === '(') {
            depth += 1;
        }
        else if (char === ')') {
            depth = Math.max(0, depth - 1);
        }
        else if (char === '\n' && depth === 0) {
            start = index + 1;
        }
    }
    return start;
};
const isCssSelectorHash = (code, offset, indented) => {
    const before = code.slice(0, offset);
    const statementStart = indented
        ? indentedStatementStart(before)
        : Math.max(before.lastIndexOf('{'), before.lastIndexOf('}'), before.lastIndexOf(';')) + 1;
    const prelude = before.slice(statementStart).trimStart();
    const atRule = /^@([\w-]+)/.exec(prelude);
    if (atRule) {
        if (insideSelectorFunction(prelude)) {
            return true;
        }
        return SELECTOR_AT_RULES.includes((atRule[1] ?? '').toLowerCase());
    }
    if (indented) {
        if (/^(?:\$?[\w-]+\s*:(?:\s|$)|[\w$-]+\s*=)/.test(prelude)) {
            return false;
        }
        const indent = /^[ \t]*/.exec(code.slice(statementStart))?.[0].length ?? 0;
        const nextLine = code
            .slice(offset)
            .split('\n')
            .slice(1)
            .find((line) => line.trim() !== '');
        if (nextLine !== undefined && (/^[ \t]*/.exec(nextLine)?.[0].length ?? 0) > indent) {
            return true;
        }
        const lineEnd = code.indexOf('\n', offset);
        return /,\s*$/.test(code.slice(offset, lineEnd === -1 ? code.length : lineEnd));
    }
    if (/^\$?[\w-]+\s*:\s/.test(prelude)) {
        return false;
    }
    const rest = code.slice(offset);
    const brace = rest.search(/[{;}]/);
    return brace !== -1 && rest[brace] === '{';
};
const within = (index, ranges) => ranges.some(([start, end]) => index >= start && index < end);
const ISSUE_REFERENCE = /\b(?:issues?|prs?|pull requests?|tickets?|fixes|fixed|closes|closed|refs?|see)\s*$/i;
const FRAGMENT_REFERENCE = /(?:(?<![:.\w-])(?:href|to)\s*=\s*["']|\burl\(\s*['"]?)$/i;
const SELECTOR_METHODS = ['querySelector', 'querySelectorAll', 'closest', 'matches'];
const literalTextRanges = (node) => node.type === 'TemplateLiteral' ? node.quasis.map((quasi) => quasi.range) : [node.range];
const ROUTER_METHODS = ['push', 'replace', 'resolve'];
const isRouterReceiver = (node) => {
    if (node?.type === 'Identifier') {
        return node.name === 'router' || node.name === '$router';
    }
    if (node?.type === 'MemberExpression') {
        const property = node.property;
        return (node.computed !== true &&
            property.type === 'Identifier' &&
            (property.name === 'router' || property.name === '$router'));
    }
    if (node?.type === 'CallExpression') {
        const callee = node.callee;
        return callee.type === 'Identifier' && callee.name === 'useRouter';
    }
    return false;
};
const methodName = (callee) => {
    if (callee?.type !== 'MemberExpression') {
        return null;
    }
    const property = callee.property;
    if (callee.computed !== true) {
        return property.type === 'Identifier' ? property.name : null;
    }
    return property.type === 'Literal' && typeof property.value === 'string' ? property.value : null;
};
const resultLiterals = (node) => {
    const current = unwrapTypeScript(node ?? null);
    switch (current?.type) {
        case 'Literal':
            return typeof current.value === 'string' ? [current] : [];
        case 'TemplateLiteral':
            return [current];
        case 'ConditionalExpression':
            return [
                ...resultLiterals(current.consequent),
                ...resultLiterals(current.alternate),
            ];
        case 'LogicalExpression':
            return [
                ...(current.operator === '&&' ? [] : resultLiterals(current.left)),
                ...resultLiterals(current.right),
            ];
        default:
            return [];
    }
};
const isRouterLocation = (object, parents) => {
    let node = object;
    let parent = parents.get(node) ?? null;
    while (((parent?.type === 'TSAsExpression' ||
        parent?.type === 'TSSatisfiesExpression' ||
        parent?.type === 'TSNonNullExpression') &&
        parent.expression === node) ||
        (parent?.type === 'ConditionalExpression' && (parent.consequent === node || parent.alternate === node)) ||
        (parent?.type === 'LogicalExpression' &&
            (parent.right === node || (parent.operator !== '&&' && parent.left === node)))) {
        node = parent;
        parent = parents.get(node) ?? null;
    }
    if (parent?.type === 'VExpressionContainer') {
        const attribute = parent.parent;
        const key = attribute?.key;
        return attribute?.type === 'VAttribute' && key?.name?.name === 'bind' && key.argument?.name === 'to';
    }
    if (parent?.type === 'CallExpression' && parent.arguments[0] === node) {
        const callee = parent.callee;
        return (ROUTER_METHODS.includes(methodName(callee) ?? '') && isRouterReceiver(callee.object));
    }
    return false;
};
const referenceRanges = (context) => {
    const ranges = [];
    const parents = new Map();
    const visit = (node, parent) => {
        if (node === null || typeof node !== 'object' || parents.has(node)) {
            return;
        }
        if (Array.isArray(node)) {
            node.forEach((item) => visit(item, parent));
            return;
        }
        const current = node;
        if (parent) {
            parents.set(current, parent);
        }
        if (current.type === 'ObjectExpression' && isRouterLocation(current, parents)) {
            for (const property of current.properties) {
                const key = property.key;
                const value = property.value;
                if (property.type === 'Property' && property.computed !== true && (key?.name ?? key?.value) === 'hash') {
                    resultLiterals(value).forEach((literal) => ranges.push(...literalTextRanges(literal)));
                }
            }
        }
        if (current.type === 'CallExpression') {
            const callee = current.callee;
            const name = methodName(callee) ?? '';
            const selector = SELECTOR_METHODS.includes(name);
            const routerLocation = ROUTER_METHODS.includes(name) && isRouterReceiver(callee?.object);
            if (selector || routerLocation) {
                resultLiterals(current.arguments?.[0]).forEach((literal) => ranges.push(...literalTextRanges(literal)));
            }
        }
        if (current.type === 'PrivateIdentifier') {
            ranges.push(current.range);
        }
        if (current.type === 'VAttribute' && current.directive === true) {
            const key = current.key;
            const value = current.value;
            if (key.name?.name === 'bind' && (key.argument?.name === 'href' || key.argument?.name === 'to')) {
                resultLiterals(value?.expression).forEach((literal) => ranges.push(...literalTextRanges(literal)));
            }
        }
        for (const [key, value] of Object.entries(current)) {
            if (key !== 'parent' &&
                key !== 'loc' &&
                key !== 'range' &&
                key !== 'tokens' &&
                key !== 'comments' &&
                key !== 'errors') {
                visit(value, current);
            }
        }
    };
    visit(context.sourceCode.ast, null);
    return ranges;
};
const styleAttributeRanges = (context) => {
    const ranges = [];
    const visit = (node) => {
        if (!node || node.type !== 'VElement') {
            return;
        }
        const startTag = node.startTag;
        for (const attribute of startTag?.attributes ?? []) {
            const key = attribute.key;
            const value = attribute.value;
            const isStyle = attribute.directive === true
                ? typeof key.name === 'object' && key.name.name === 'bind' && key.argument?.name === 'style'
                : key.name === 'style';
            if (isStyle && value) {
                ranges.push(value.range);
            }
        }
        node.children?.forEach(visit);
    };
    visit(context.sourceCode.ast.templateBody);
    return ranges;
};
const slotShorthandRanges = (context) => {
    const ranges = [];
    const visit = (node) => {
        if (!node || node.type !== 'VElement') {
            return;
        }
        const startTag = node.startTag;
        for (const attribute of startTag?.attributes ?? []) {
            const key = attribute.key;
            if (attribute.directive === true && key?.name?.rawName === '#' && key.range) {
                ranges.push(key.range);
            }
        }
        node.children?.forEach(visit);
    };
    visit(context.sourceCode.ast.templateBody);
    return ranges;
};
const noHexColours = {
    meta: {
        type: 'suggestion',
        docs: { description: 'Disallow hex colours in Vue files; use theme tokens' },
        schema: [],
        messages: {
            hex: '`{{value}}` is a hex colour. Use a theme variable such as var(--el-color-danger) or a theme utility.',
        },
    },
    create: (context) => ({
        Program() {
            const text = context.sourceCode.text;
            const blocks = styleBlocks(context);
            const styles = blocks.map((block) => [block.start, block.end]);
            const comments = [
                ...context.sourceCode.getAllComments().map((comment) => comment.range),
                ...(documentFragment(context)?.comments ?? []).map((comment) => comment.range),
                ...slotShorthandRanges(context),
                ...referenceRanges(context),
            ];
            const styleAttributes = styleAttributeRanges(context);
            const report = (index, value) => context.report({
                loc: {
                    start: context.sourceCode.getLocFromIndex(index),
                    end: context.sourceCode.getLocFromIndex(index + value.length),
                },
                messageId: 'hex',
                data: { value },
            });
            for (const match of text.matchAll(HEX_COLOUR)) {
                const value = match[0];
                const index = match.index;
                const before = text.slice(Math.max(0, index - 30), index);
                if (within(index, styles) || within(index, comments) || FRAGMENT_REFERENCE.test(before)) {
                    continue;
                }
                if (/^#\d+$/.test(value) && !within(index, styleAttributes) && ISSUE_REFERENCE.test(before)) {
                    continue;
                }
                report(index, value);
            }
            for (const block of blocks) {
                const code = cssCode(text, block);
                for (const match of code.matchAll(HEX_COLOUR)) {
                    if (!isCssSelectorHash(code, match.index, block.indented)) {
                        report(block.start + match.index, match[0]);
                    }
                }
            }
        },
    }),
};
exports.designSystemRules = {
    'no-hex-colors': noHexColours,
    'no-gray-utilities': noGrayUtilities,
    'no-theme-opacity': noThemeOpacity,
    'no-primary-body-text': noPrimaryBodyText,
    'no-card-shadow': noCardShadow,
    'no-deprecated-classes': noDeprecatedClasses,
    'no-legacy-breakpoints': noLegacyBreakpoints,
};
exports.designSystemPlugin = {
    meta: { name: 'fb-design' },
    rules: exports.designSystemRules,
};
const designSystemRuleLevels = (level) => Object.fromEntries(Object.keys(exports.designSystemRules).map((name) => [`fb-design/${name}`, level]));
exports.designSystemRuleLevels = designSystemRuleLevels;
//# sourceMappingURL=design-system.js.map