import { describe, expect, it, vi } from "vitest";

/**
 * Regression test for issue #150: Gauge sometimes ignores _javascript values on page load
 * https://github.com/brunosabot/streamline-card/issues/150
 *
 * Bug: On a cold page load, the card type (gauge) is not defined yet. Home
 * Assistant then creates an element that is not upgraded, and applies the
 * creation config with `whenDefined(...).then(setConfig)`. Streamline Card sent
 * its evaluated config with `setConfig?.()` while the element was still not
 * upgraded, so it was silently skipped, and the raw config (with
 * `max_javascript`) was applied last.
 *
 * Expected: once the card is defined, it receives the evaluated config
 * (`max` from `max_javascript`, no `_javascript` key left).
 */
const calls = [];

const createCardElement = vi.fn((config) => {
  const element = document.createElement("hui-lazy-gauge");
  // Same as Home Assistant: apply the creation config once the type is defined
  customElements.whenDefined("hui-lazy-gauge").then(() => element.setConfig(config));
  return element;
});

vi.mock("../getLovelace-helper", () => ({
  getLovelace: () => ({
    config: {
      streamline_templates: {
        peak_gauge: {
          card: {
            entity: "sensor.power_demand",
            max_javascript: "return 30;",
            type: "gauge",
          },
        },
      },
    },
  }),
  getLovelaceCast: () => null,
}));

window.loadCardHelpers = () => Promise.resolve({ createCardElement });

const nextFrame = () =>
  new Promise((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  });

describe("Issue #150 - Lazily loaded card receives the evaluated config", () => {
  it("should apply the evaluated _javascript config once the card type is defined", async () => {
    await import("../streamline-card");
    await customElements.whenDefined("streamline-card");

    const element = document.createElement("streamline-card");
    element.setConfig({ template: "peak_gauge" });
    document.body.appendChild(element);
    element.hass = { areas: {}, states: {}, user: {} };

    // Let the card flush its pending config update while "hui-lazy-gauge" is still undefined
    await nextFrame();

    customElements.define(
      "hui-lazy-gauge",
      class extends HTMLElement {
        setConfig(config) {
          this.config = config;
          calls.push(config);
        }
      },
    );
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });

    expect(calls.length).toBeGreaterThan(0);
    expect(calls.at(-1)).toMatchObject({ max: 30 });
    expect(calls.at(-1)).not.toHaveProperty("max_javascript");
  });
});
