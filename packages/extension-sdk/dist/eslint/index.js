"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.designSystemConfigs = exports.DEPRECATED_CLASSES = exports.designSystemRules = exports.designSystemRuleLevels = exports.designSystemPlugin = void 0;
const design_system_1 = require("./design-system");
var design_system_2 = require("./design-system");
Object.defineProperty(exports, "designSystemPlugin", { enumerable: true, get: function () { return design_system_2.designSystemPlugin; } });
Object.defineProperty(exports, "designSystemRuleLevels", { enumerable: true, get: function () { return design_system_2.designSystemRuleLevels; } });
Object.defineProperty(exports, "designSystemRules", { enumerable: true, get: function () { return design_system_2.designSystemRules; } });
var deprecated_classes_1 = require("./deprecated-classes");
Object.defineProperty(exports, "DEPRECATED_CLASSES", { enumerable: true, get: function () { return deprecated_classes_1.DEPRECATED_CLASSES; } });
const designSystemConfigs = (options = {}) => [
    {
        name: 'fb-design/rules',
        files: options.files ?? ['**/*.vue'],
        plugins: { 'fb-design': design_system_1.designSystemPlugin },
        rules: (0, design_system_1.designSystemRuleLevels)(options.level ?? 'error'),
    },
];
exports.designSystemConfigs = designSystemConfigs;
//# sourceMappingURL=index.js.map