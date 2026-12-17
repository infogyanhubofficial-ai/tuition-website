import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeStoryHtml } from "../lib/story-html.mjs";

test("keeps article structure, Unicode, safe links and figures", () => {
  const html = '<h2>शिक्षा</h2><p><strong>Lesson</strong> <a href="/review">Review</a></p>' +
    '<blockquote><ol><li><code>a &lt; b</code></li></ol></blockquote>' +
    '<figure><img src="https://example.org/course.png" alt="Diagram" /><figcaption>Fig 1</figcaption></figure>';
  assert.equal(sanitizeStoryHtml(html), html);
});

test("removes executable markup and presentation overrides from stored HTML", () => {
  const html = '<script>void 0</script><iframe></iframe><svg></svg>' +
    '<p id="test" style="color:red" onclick="void 0">Keep this</p>';
  assert.equal(sanitizeStoryHtml(html), "<p>Keep this</p>");
});

test("drops unsafe URL attributes without losing captions or link text", () => {
  const html = '<a href="javascript:void(0)">A</a><a href="//example.org">B</a>' +
    '<img src="data:text/plain,hello" alt="C" onerror="void 0">';
  assert.equal(sanitizeStoryHtml(html), '<a>A</a><a>B</a><img alt="C" />');
});

test("missing or non-text content falls back to the empty state", () => {
  for (const content of [null, undefined, {}, 123, ""]) {
    assert.equal(sanitizeStoryHtml(content), "");
  }
});
