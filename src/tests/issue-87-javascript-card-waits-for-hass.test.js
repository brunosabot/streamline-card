import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Regression test for issue #87: console error with a grid card built with cards_javascript
 * https://github.com/brunosabot/streamline-card/issues/87
 *
 * Bug: a template with `*_javascript` keys can only be evaluated once Home Assistant gives the card its
 * `hass`. The inner card was created before that, from the raw template: a grid without `cards`, which
 * Home Assistant rejects with an `Invalid configuration` error in the console, until the card was
 * recreated.
 *
 * Expected: the inner card is created once, from the evaluated config, when `hass` is available.
 */
vi.mock("../getLovelace-helper", () => ({
  getLovelace: () => ({
    config: {
      streamline_templates: {
        "js-grid": {
          card: {
            cards_javascript: "return [{ type: 'button', entity: 'light.a' }];",
            columns: 2,
            type: "grid",
          },
        },
        "plain-tile": { card: { entity: "light.a", type: "tile" } },
      },
    },
  }),
  getLovelaceCast: () => null,
}));

const createCardElement = vi.fn();

const flush = () =>
  new Promise((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  });

describe("Issue #87 - a card with a JavaScript template waits for hass", () => {
  beforeAll(async () => {
    window.loadCardHelpers = () =>
      Promise.resolve({
        createCardElement: (config) => {
          createCardElement(config);
          return document.createElement("div");
        },
      });

    await import("../streamline-card");
    await customElements.whenDefined("streamline-card");
  });

  beforeEach(() => {
    createCardElement.mockClear();
  });

  it("does not create the inner card from the raw config before hass", () => {
    const card = document.createElement("streamline-card");
    card.setConfig({ template: "js-grid", type: "custom:streamline-card" });
    document.body.append(card);

    expect(createCardElement).not.toHaveBeenCalled();
  });

  it("creates it once with the evaluated config when hass arrives", async () => {
    const card = document.createElement("streamline-card");
    card.setConfig({ template: "js-grid", type: "custom:streamline-card" });
    document.body.append(card);

    card.hass = { states: {} };
    await flush();

    expect(createCardElement).toHaveBeenCalledTimes(1);
    expect(createCardElement.mock.calls[0][0]).toEqual({
      cards: [{ entity: "light.a", type: "button" }],
      columns: 2,
      type: "grid",
    });
  });

  it("still creates a template without JavaScript at once", () => {
    const card = document.createElement("streamline-card");
    card.setConfig({ template: "plain-tile", type: "custom:streamline-card" });
    document.body.append(card);

    expect(createCardElement).toHaveBeenCalledTimes(1);
  });
});
