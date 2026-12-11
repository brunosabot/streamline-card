import { describe, expect, it, vi } from "vitest";
import hass from "../__fixtures__/hass.fixture";

/**
 * Regression test for issue #150: Gauge sometimes ignores _javascript values on page load
 * https://github.com/brunosabot/streamline-card/issues/150
 *
 * Bug: Home Assistant lazy-loads built-in cards such as `gauge`.
 * When the card is not defined yet,
 * `createCardElement` returns an element that is not upgraded
 * and applies the initial config once the element gets defined.
 * The evaluated config (sent when `hass` arrives)
 * was passed to `setConfig?.()` on the not-yet-upgraded element,
 * which silently did nothing.
 * The raw config was then applied by Home Assistant and never replaced.
 *
 * Expected: The gauge always gets the evaluated config (colours, max and name),
 * even on a cold page load.
 */
const TAG = "hui-issue-150-gauge-card";
const setConfigCalls = [];

/*
 * Mimic Home Assistant's lazy card creation:
 * the element is created before its class is defined,
 * and the initial config is applied once it is defined.
 */
const createCardElement = vi.fn((config) => {
  const element = document.createElement(TAG);
  customElements.whenDefined(TAG).then(() => {
    customElements.upgrade(element);
    element.setConfig(config);
  });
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
            min: 0,
            needle: true,
            segments_javascript:
              "return [{ from: 0, color: 'green' }, { from: 18, color: 'red' }];",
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
    requestAnimationFrame(resolve);
  });

describe("Issue #150 - Gauge sometimes ignores _javascript values on page load", () => {
  it("should apply the evaluated config once the lazy-loaded card is defined", async () => {
    await import("../streamline-card");
    await customElements.whenDefined("streamline-card");

    const element = document.createElement("streamline-card");
    element.setConfig({ template: "peak_gauge" });
    document.body.appendChild(element);

    element.hass = {
      ...hass,
      states: { ...hass.states, "sensor.power_demand": { state: "12" } },
    };
    await nextFrame();

    customElements.define(
      TAG,
      class extends HTMLElement {
        setConfig(config) {
          this.config = config;
          setConfigCalls.push(config);
        }
      },
    );
    await nextFrame();
    await nextFrame();

    expect(setConfigCalls.at(-1)).toEqual({
      entity: "sensor.power_demand",
      max: 30,
      min: 0,
      needle: true,
      segments: [
        { color: "green", from: 0 },
        { color: "red", from: 18 },
      ],
      type: "gauge",
    });
  });
});
