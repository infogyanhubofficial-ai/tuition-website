import sanitizeHtml from "sanitize-html";

// Treat every read as untrusted, including previously published articles.
// Keep this at the server render boundary so drafts remain editable.
export function sanitizeStoryHtml(content) {
  if (typeof content !== "string") return "";
  return sanitizeHtml(content, {
    allowedTags: [
      "p", "br", "hr", "div", "span", "h1", "h2", "h3", "h4", "h5", "h6",
      "strong", "b", "em", "i", "u", "s", "del", "mark", "sub", "sup",
      "blockquote", "pre", "code", "ul", "ol", "li", "a", "figure",
      "figcaption", "img", "table", "caption", "thead", "tbody", "tfoot",
      "tr", "th", "td",
    ],
    allowedAttributes: {
      a: ["href", "title"],
      img: ["src", "alt", "title"],
      ol: ["start"],
      th: ["scope", "colspan", "rowspan"],
      td: ["colspan", "rowspan"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesByTag: { img: ["https"] },
    allowProtocolRelative: false,
  });
}
