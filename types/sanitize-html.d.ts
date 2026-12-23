declare module 'sanitize-html' {
  interface IOptions {
    allowedTags?: string[] | false;
    allowedAttributes?: Record<string, string[]> | false;
    allowedSchemes?: string[];
    allowedSchemesAppliedToAttributes?: string[];
    transformTags?: Record<string, unknown>;
  }
  function sanitizeHtml(dirty: string, options?: IOptions): string;
  namespace sanitizeHtml {
    function simpleTransform(tagName: string, attribs: Record<string, string>, merge?: boolean): unknown;
  }
  export default sanitizeHtml;
}
