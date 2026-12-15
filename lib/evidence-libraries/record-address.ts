/** The record's page on the community. */
export const recordHref = (address: string, itemKey: string) => new URL(`/lib/${encodeURIComponent(itemKey)}`, address).href;
