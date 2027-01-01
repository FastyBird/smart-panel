import { type InjectionKey, type ShallowRef, type TemplateRef, inject, onBeforeUnmount, onMounted, provide, shallowRef } from 'vue';

export interface IFormSection {
	id: string;
	/** Read when it is shown, so a change of language is followed */
	title: () => string;
	el: HTMLElement;
}

interface IFormSectionsRegistry {
	add: (section: IFormSection) => void;
	remove: (id: string) => void;
}

const formSectionsKey: InjectionKey<IFormSectionsRegistry> = Symbol('FB-Form-Sections');

/**
 * Collects the sections of the forms drawn below, in the order of the page. The page gets to know them without the form
 * having to list them, so a form of an extension is covered too.
 */
export const provideFormSections = (): { sections: Readonly<ShallowRef<IFormSection[]>> } => {
	const sections = shallowRef<IFormSection[]>([]);

	provide(formSectionsKey, {
		add: (section: IFormSection): void => {
			sections.value = [...sections.value, section].sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
		},
		remove: (id: string): void => {
			sections.value = sections.value.filter((section) => section.id !== id);
		},
	});

	return { sections };
};

/** Makes a section known to the page around it. Outside such a page it does nothing */
export const useFormSection = (id: string, title: () => string, el: TemplateRef<HTMLElement>): void => {
	const registry = inject(formSectionsKey, null);

	onMounted((): void => {
		if (el.value !== null) {
			registry?.add({ id, title, el: el.value });
		}
	});

	onBeforeUnmount((): void => registry?.remove(id));
};
