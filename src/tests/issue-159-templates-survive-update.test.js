import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Regression test for issue #159: the templates file is deleted by an update
 * https://github.com/brunosabot/streamline-card/issues/159
 *
 * Bug: the Home Assistant marketplace (like HACS) empties the card's folder on every update and only
 * writes the files of the release. A streamline_templates.yaml stored in that folder was lost.
 *
 * Expected: hacs.json declares a persistent directory that the marketplace keeps across updates, and the
 * card looks for its templates file in it first.
 */
const TEMPLATES = "keep-me:\n  card:\n    type: markdown\n    content: ok\n";

describe("Issue #159 - templates file that survives an update", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("declares a persistent directory in hacs.json", async () => {
    const hacs = (await import("../../hacs.json")).default;

    expect(hacs.persistent_directory).toBe("templates");
  });

  it("loads the templates file from the persistent directory first", async () => {
    const urls = [];
    globalThis.fetch = vi.fn((url) => {
      urls.push(String(url));
      return Promise.resolve(
        String(url).startsWith("/hacsfiles/streamline-card/templates/streamline_templates.yaml")
          ? { ok: true, text: () => Promise.resolve(TEMPLATES) }
          : { ok: false },
      );
    });

    const { loadRemoteTemplates, getRemoteTemplates } = await import("../templateLoader");
    await loadRemoteTemplates();

    expect(urls[0]).toBe("/hacsfiles/streamline-card/templates/streamline_templates.yaml");
    expect(Object.keys(getRemoteTemplates())).toContain("keep-me");
  });

  it("still falls back to the previous locations", async () => {
    globalThis.fetch = vi.fn((url) =>
      Promise.resolve(
        String(url).startsWith("/local/streamline-card/streamline_templates.yaml")
          ? { ok: true, text: () => Promise.resolve(TEMPLATES) }
          : { ok: false },
      ),
    );

    const { loadRemoteTemplates, getRemoteTemplates } = await import("../templateLoader");
    await loadRemoteTemplates();

    expect(Object.keys(getRemoteTemplates())).toContain("keep-me");
  });
});
