export type StateViewKind = 'empty' | 'loading' | 'error' | 'not-found';

export type StateViewProps = {
	kind?: StateViewKind;
	icon?: string;
	title?: string;
	description?: string;
	// 1 only where the state is the whole page and nothing else on it is an `<h1>`
	headingLevel?: 1 | 2;
};
