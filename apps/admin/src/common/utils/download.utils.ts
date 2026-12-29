/** Offers a text as a file to save; the object URL is let go a moment later, once the browser has taken it */
export const downloadTextFile = (content: string, fileName: string, contentType: string): void => {
	const blob = new Blob([content], { type: contentType });
	const objectUrl = URL.createObjectURL(blob);

	const link = document.createElement('a');

	link.href = objectUrl;
	link.download = fileName;
	link.click();

	setTimeout((): void => URL.revokeObjectURL(objectUrl), 2_000);
};
