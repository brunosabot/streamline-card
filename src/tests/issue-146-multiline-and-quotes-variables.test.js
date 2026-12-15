import { describe, expect, it } from "vitest";
import evaluateVariables from "../evaluateVariables-helper";

/**
 * Regression test for issue #146: multiline strings and double quotes in variables cause a
 * JSON.parse SyntaxError
 * https://github.com/brunosabot/streamline-card/issues/146
 *
 * Bug: the template is serialized to JSON, each variable is substituted in that text, then the text is
 * parsed again. A string variable holding a line break or a double quote produced invalid JSON
 * ("Bad control character in string literal in JSON").
 *
 * Expected: a string variable keeps its exact value, whatever characters it holds.
 */
const render = (text) =>
  evaluateVariables({ card: { content: "[[text]]", type: "markdown" } }, { text }).content;

const renderInside = (text) =>
  evaluateVariables({ card: { content: "Before [[text]] after", type: "markdown" } }, { text })
    .content;

describe("Issue #146 - string variables with line breaks and quotes", () => {
  it("keeps a single-line value with single quotes", () => {
    const text = "<span style='color:red;'>Hello</span>";

    expect(render(text)).toBe(text);
  });

  it("keeps a multiline value written with |", () => {
    const text = "<span style='color:red;'>\n  Hello\n</span>\n";

    expect(render(text)).toBe(text);
  });

  it("keeps a multiline value written with >", () => {
    const text = "<span style='color:red;'> Hello </span>\n";

    expect(render(text)).toBe(text);
  });

  it("keeps a value with double quotes", () => {
    const text = '<span style="color:red;">Hello</span>';

    expect(render(text)).toBe(text);
  });

  it("keeps a value with double quotes inside a longer string", () => {
    expect(renderInside('say "hi"\nthen leave')).toBe('Before say "hi"\nthen leave after');
  });

  it("keeps backslashes and tabs", () => {
    const text = "C:\\temp\\file\tend";

    expect(render(text)).toBe(text);
  });

  it("does not interpret replacement patterns such as $&", () => {
    const text = "price $& and $1";

    expect(render(text)).toBe(text);
  });
});
