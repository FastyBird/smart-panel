export type IStatsSpacesProps = {
	loading: boolean;
	/** The spaces could not be read: the tile says there is no figure, instead of loading for ever or counting the ones known before */
	failed?: boolean;
};
