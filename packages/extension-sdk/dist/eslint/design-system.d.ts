import type { Rule } from 'eslint';
export declare const designSystemRules: {
    'no-hex-colors': Rule.RuleModule;
    'no-gray-utilities': Rule.RuleModule;
    'no-theme-opacity': Rule.RuleModule;
    'no-primary-body-text': Rule.RuleModule;
    'no-card-shadow': Rule.RuleModule;
    'no-deprecated-classes': Rule.RuleModule;
    'no-legacy-breakpoints': Rule.RuleModule;
};
export declare const designSystemPlugin: {
    meta: {
        name: string;
    };
    rules: {
        'no-hex-colors': Rule.RuleModule;
        'no-gray-utilities': Rule.RuleModule;
        'no-theme-opacity': Rule.RuleModule;
        'no-primary-body-text': Rule.RuleModule;
        'no-card-shadow': Rule.RuleModule;
        'no-deprecated-classes': Rule.RuleModule;
        'no-legacy-breakpoints': Rule.RuleModule;
    };
};
export declare const designSystemRuleLevels: (level: "warn" | "error" | "off") => Record<string, "warn" | "error" | "off">;
