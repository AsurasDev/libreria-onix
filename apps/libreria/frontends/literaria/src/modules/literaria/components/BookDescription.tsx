import { descriptionHtml } from "../lib/description-html"

export default function BookDescription({ text, className = "" }: {
  text?: string
  className?: string
}) {
  if (!text) return null
  return <div
    className={`book-description ${className}`}
    dangerouslySetInnerHTML={{ __html: descriptionHtml(text) }}
  />
}
