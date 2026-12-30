/** The registration owns the device, its channels and every property descriptor. */
export const isManagedDisplay = (record: { type: string } | null | undefined): boolean => record?.type === 'devices-display';
