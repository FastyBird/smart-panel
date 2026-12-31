import type { AppTheme } from '../../../../common';
import type { IUser } from '../../../users';
import type { FormResultType } from '../../auth.constants';

export type SettingsProfileFormFields = {
	email: string | null;
	firstName: string | null;
	lastName: string | null;
	language: string | null;
	theme: AppTheme;
};

export type SettingsProfileFormProps = {
	profile: IUser;
	remoteFormSubmit?: boolean;
	remoteFormResult?: FormResultType;
	remoteFormReset?: boolean;
};
