import { type NumberFormatSetting, formatNumber } from './number.utils';

export const formatPercent = (n?: number | null, fd: number = 2, numberFormat?: NumberFormatSetting): string => {
	return n == null ? '—' : `${formatNumber(n, { minimumFractionDigits: 0, maximumFractionDigits: fd }, numberFormat)}%`;
};
