import sanitizeHtml from "sanitize-html"

export function descriptionHtml(value: string): string {
  return sanitizeHtml(value, {
    allowedTags: ["p", "br", "strong", "em", "b", "i", "u", "ul", "ol", "li", "blockquote"],
    allowedAttributes: {},
    disallowedTagsMode: "discard",
  })
}
