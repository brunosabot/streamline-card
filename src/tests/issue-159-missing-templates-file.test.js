import { describe, expect, it, vi } from "vitest";

/**
 * Regression test: a streamline_templates.yaml that can't be loaded must not
 * leave the card blank without a message.
 *
 * Bug: `prepareTemplates()` called `loadRemoteTemplates().then(...)` without a
 * catch, and `thrower()` stays silent until the templates are loaded. When the
 * file is unreachable (deleted by an update, wrong folder) the card rendered
 * nothing and no error card was shown.
 *
 * Expected: the card shows an error card naming the missing template, both when
 * the file can't be fetched and when it loads without the template.
 */
const loader = vi.hoisted(() => ({ isLoaded: null, load: null }));

const createCardElement = vi.fn(() => document.createElement("div"));

vi.mock("../getLovelace-helper", () => ({
  getLovelace: () => ({ config: {} }),
  getLovelaceCast: () => null,
}));

vi.mock("../templateLoader", () => ({
  getIsTemplateLoaded: () => loader.isLoaded,
  getRemoteTemplates: () => ({}),
  loadRemoteTemplates: () => loader.load(),
}));

window.loadCardHelpers = () => Promise.resolve({ createCardElement });

async function createStreamlineCard() {
  await import("../streamline-card");
  await customElements.whenDefined("streamline-card");
  createCardElement.mockClear();

  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const element = document.createElement("streamline-card");
  parent.appendChild(element);
  element.setConfig({ template: "missing" });
  return element;
}

describe("Missing streamline_templates.yaml - the card shows an error", () => {
  it("shows an error card when the templates file can't be fetched", async () => {
    loader.isLoaded = null;
    loader.load = () => Promise.reject(new Error("not found"));

    const element = await createStreamlineCard();

    await vi.waitFor(() =>
      expect(createCardElement).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "error",
          message: expect.stringContaining('"missing"'),
        }),
      ),
    );
    expect(element.shadowRoot.children).toHaveLength(1);
  });

  it("shows an error card when the file loads but the template is absent", async () => {
    loader.isLoaded = null;
    loader.load = () => {
      loader.isLoaded = true;
      return Promise.resolve(true);
    };

    const element = await createStreamlineCard();

    await vi.waitFor(() =>
      expect(createCardElement).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "error",
          message: expect.stringContaining('"missing"'),
        }),
      ),
    );
    expect(element.shadowRoot.children).toHaveLength(1);
  });
});
