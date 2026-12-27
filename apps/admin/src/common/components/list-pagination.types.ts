export interface ListPaginationProps {
	total: number;
	// How many pages there are when they do not hold a fixed number of rows, such as spaces paged by zone
	pageCount?: number | null;
	// Only the count: a list that shows every row at once, such as the swipe order of pages
	countOnly?: boolean;
}
