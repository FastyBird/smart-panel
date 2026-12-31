import type { IUser } from '../../../users';

export type SettingsPasswordFormFields = {
	currentPassword: string;
	newPassword: string;
	repeatPassword: string;
};

export type SettingsPasswordFormProps = {
	profile: IUser;
};
