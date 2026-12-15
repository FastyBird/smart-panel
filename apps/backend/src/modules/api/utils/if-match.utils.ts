/**
 * The revision an `If-Match` request header names, for resources whose entity tag is their integer revision.
 *
 * `undefined` when there is no header, or it is `*` (any current representation), so the write is not conditional.
 * `null` when the header is present but is not one revision: an empty value, a list of tags, a non-integer or a revision below 1. The
 * tag may be strong (`"3"`), weak (`W/"3"`) or bare (`3`); a weak tag is accepted because the revision is the whole
 * comparison.
 */
export const parseIfMatchRevision = (header: string | string[] | undefined): number | null | undefined => {
	if (header === undefined) {
		return undefined;
	}

	const value = (Array.isArray(header) ? header.join(',') : header).trim();

	if (value === '*') {
		return undefined;
	}

	const match = /^(?:W\/)?(?:"([0-9]+)"|([0-9]+))$/.exec(value);

	if (!match) {
		return null;
	}

	const revision = Number(match[1] ?? match[2]);

	return Number.isSafeInteger(revision) && revision >= 1 ? revision : null;
};
