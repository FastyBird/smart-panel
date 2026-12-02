import type { Linter } from 'eslint';
export { designSystemPlugin, designSystemRuleLevels, designSystemRules } from './design-system';
export { DEPRECATED_CLASSES } from './deprecated-classes';
export type DesignSystemLevel = 'warn' | 'error' | 'off';
export declare const designSystemConfigs: (options?: {
    files?: string[];
    level?: DesignSystemLevel;
}) => Linter.Config[];
