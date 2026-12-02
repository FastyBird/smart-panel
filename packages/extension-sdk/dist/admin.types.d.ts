export interface AdminPluginFormSectionProps {
    title: string;
    description?: string;
    advanced?: boolean;
    expanded?: boolean;
}
export interface AdminSecretInputProps {
    modelValue?: string | null;
    savedHint?: string | null;
    placeholder?: string;
    name?: string;
    disabled?: boolean;
    removable?: boolean;
    type?: 'password' | 'textarea';
    rows?: number;
}
export interface AdminSecretInputExpose {
    reset: () => void;
}
export interface AdminTestConnectionResult {
    ok: boolean;
    message: string;
}
export interface AdminTestConnectionProps {
    run: () => Promise<AdminTestConnectionResult>;
    label?: string;
    disabled?: boolean;
}
export type AdminStatusTagStatus = 'ok' | 'warn' | 'danger' | 'info' | 'critical' | 'primary';
export interface AdminStatusTagProps {
    status: AdminStatusTagStatus;
    label?: string;
}
export declare const ADMIN_CONFIG_PLUGIN_ELEMENT_TYPE = "config";
export declare const ADMIN_CONFIG_MODULE_NAME = "config-module";
export type AdminPluginFormResult = 'none' | 'working' | 'error' | 'ok';
export interface AdminPluginConfigEditFormProps<TConfig extends {
    type: string;
    enabled: boolean;
} = {
    type: string;
    enabled: boolean;
}> {
    config: TConfig;
    remoteFormSubmit?: boolean;
    remoteFormResult?: AdminPluginFormResult;
    remoteFormReset?: boolean;
    remoteFormChanged?: boolean;
}
export interface AdminPluginConfigEditFormEmits {
    (e: 'update:remote-form-submit', remoteFormSubmit: boolean): void;
    (e: 'update:remote-form-result', remoteFormResult: AdminPluginFormResult): void;
    (e: 'update:remote-form-reset', remoteFormReset: boolean): void;
    (e: 'update:remote-form-changed', formChanged: boolean): void;
}
