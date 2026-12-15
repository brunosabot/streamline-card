import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Regression test for issue #99: card_mod is not working in templates with picture-elements elements
 * https://github.com/brunosabot/streamline-card/issues/99
 *
 * Bug: card-mod reads `card_mod` from the config of the element Home Assistant creates (the
 * streamline-card), not from the hui element streamline-card creates inside. A `card_mod` written in
 * an `element` template was never applied, while the same block on the streamline-card element worked.
 *
 * Expected: the `card_mod` of an `element` template is applied to the streamline-card element, so a
 * selector such as `hui-state-icon-element$` reaches the inner element, as with a `card_mod` set on
 * the streamline-card itself.
 */
const cardModStyle = {
  style: { "hui-state-icon-element$": "state-badge { background: red !important; }" },
};

vi.mock("../getLovelace-helper", () => ({
  getLovelace: () => ({
    config: {
      streamline_templates: {
        "card-with-card-mod": {
          card: { card_mod: cardModStyle, type: "custom:test-card" },
        },
        "element-with-card-mod": {
          element: { card_mod: cardModStyle, entity: "[[entity]]", type: "state-icon" },
        },
        "element-without-card-mod": {
          element: { entity: "light.a", type: "state-icon" },
        },
      },
    },
  }),
  getLovelaceCast: () => null,
}));

const applyToElement = vi.fn();

const createStreamlineCard = (template, variables) => {
  const card = document.createElement("streamline-card");
  card.setConfig({ template, type: "custom:streamline-card", variables });
  return card;
};

describe("Issue #99 - card_mod in an element template", () => {
  beforeAll(async () => {
    window.loadCardHelpers = () =>
      Promise.resolve({
        createCardElement: () => document.createElement("div"),
        createHuiElement: () => document.createElement("div"),
      });

    await import("../streamline-card");
    await customElements.whenDefined("streamline-card");
  });

  beforeEach(() => {
    applyToElement.mockClear();
    if (customElements.get("card-mod") === undefined) {
      class CardMod extends HTMLElement {
        static applyToElement = applyToElement;
      }
      customElements.define("card-mod", CardMod);
    }
  });

  it("applies the template card_mod to the streamline-card element", () => {
    const card = createStreamlineCard("element-with-card-mod", { entity: "light.a" });
    document.body.append(card);

    expect(applyToElement).toHaveBeenCalledTimes(1);
    const [[element, type, styles, variables]] = applyToElement.mock.calls;
    expect(element).toBe(card);
    expect(type).toBe("element");
    expect(styles).toEqual(cardModStyle);
    expect(variables.config.entity).toBe("light.a");
  });

  it("does nothing for an element template without card_mod", () => {
    document.body.append(createStreamlineCard("element-without-card-mod"));

    expect(applyToElement).not.toHaveBeenCalled();
  });

  it("leaves a card template to card-mod", () => {
    document.body.append(createStreamlineCard("card-with-card-mod"));

    expect(applyToElement).not.toHaveBeenCalled();
  });
});
