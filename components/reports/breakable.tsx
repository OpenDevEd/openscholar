/** An identifier in pieces that each end with a "/" or a ".": a line breaks between them, never inside a name or a number, nor inside "://". */
export const breakPoints = (text: string) => text.split(/(?<=[/.])(?!\/)/);
/** Text with a line break allowed after each "/" and ".", so a DOI or an address wraps at its own seams before anywhere else. */
export const breakable = (text: string) => breakPoints(text).flatMap((part, i) => (i ? [<wbr key={i} />, part] : [part]));
