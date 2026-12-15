export function fileDisposition(name: string, inline: boolean) {
  const fallback = name.replace(/[^ -~]|["\\%]/gu, "_");
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (char) => "%" + char.charCodeAt(0).toString(16));
  return `${inline ? "inline" : "attachment"}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

/** Whether a browser shows a file of this type in its tab: only a PDF or a picture. Anything else, whatever it says it is, is saved. */
export const shownInline = (type: string) => type === "application/pdf" || /^image\/(png|jpeg|gif|webp)$/.test(type);
