import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Templates from another dashboard instead of from a file under `www`.
 *
 * Everything under `/config/www` is served without a login, so a template file
 * there can be downloaded by anyone who knows its (fixed, documented) path. A
 * dashboard config is only sent over the authenticated websocket.
 *
 * Expected, for a dashboard with `streamline_templates_dashboard`:
 * - templates come from that dashboard through `lovelace/config`, and the YAML
 *   file is not requested
 * - a missing template or an unreadable templates dashboard is reported with
 *   the dashboard's name, also when the card was created before it answered
 * - the visual editor waits for that dashboard instead of failing
 *
 * A `custom:streamline-template-card` declares a template and renders it with
 * its default variables, so the card editor previews it.
 */
const state = vi.hoisted(() => ({ config: {} }));

vi.mock("../getLovelace-helper", () => ({
  getLovelace: () => ({ config: state.config }),
  getLovelaceCast: () => null,
}));

const createCardElement = vi.fn((config) => {
  const element = document.createElement("div");
  element.setConfig = vi.fn();
  element.config = config;

  return element;
});

window.loadCardHelpers = () => Promise.resolve({ createCardElement });

const tile = {
  card: { entity: "[[entity]]", name: "[[name]]", type: "tile" },
  default: [{ name: "Default name" }],
};

const answers = {};
const callWS = vi.fn(({ url_path: urlPath }) => answers[urlPath]());

const useDashboard = (urlPath, answer) => {
  answers[urlPath] = answer;
  state.config = { streamline_templates_dashboard: urlPath };
};

const deferred = () => {
  let resolve = null;
  let reject = null;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, reject, resolve };
};

describe("Templates from another dashboard", () => {
  let loadDashboardTemplates = null;

  beforeAll(async () => {
    const root = document.createElement("home-assistant");
    root.hass = {
      callWS,
      connection: { subscribeEvents: vi.fn(() => Promise.resolve(() => undefined)) },
    };
    document.body.appendChild(root);

    ({ loadDashboardTemplates } = await import("../dashboardTemplates"));
    await import("../streamline-card");
    await customElements.whenDefined("streamline-card");
    await customElements.whenDefined("streamline-template-card");
  });

  beforeEach(() => {
    createCardElement.mockClear();
    globalThis.fetch.mockClear();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  it("renders a template from the templates dashboard and skips the YAML file", async () => {
    useDashboard("my-templates", () =>
      Promise.resolve({ streamline_templates: { remote_tile: tile } }),
    );
    const parent = document.createElement("div");
    const element = document.createElement("streamline-card");
    parent.appendChild(element);

    element.setConfig({ template: "remote_tile", variables: { entity: "sun.sun" } });

    await vi.waitFor(() => expect(createCardElement).toHaveBeenCalledTimes(1));
    expect(callWS).toHaveBeenCalledWith({ type: "lovelace/config", url_path: "my-templates" });
    expect(createCardElement).toHaveBeenCalledWith({
      entity: "sun.sun",
      name: "Default name",
      type: "tile",
    });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("names the templates dashboard when a template isn't there", async () => {
    useDashboard("my-templates", () =>
      Promise.resolve({ streamline_templates: { remote_tile: tile } }),
    );
    await loadDashboardTemplates("my-templates");
    const element = document.createElement("streamline-card");

    expect(() => element.setConfig({ template: "unknown_tile" })).toThrow(
      'The template "unknown_tile" doesn\'t exist in streamline_templates or in the templates dashboard "my-templates"',
    );
  });

  it("asks Home Assistant to rebuild a card that waited for an unreadable dashboard", async () => {
    const answer = deferred();
    useDashboard("typo-templates", () => answer.promise);
    const parent = document.createElement("div");
    const element = document.createElement("streamline-card");
    parent.appendChild(element);
    const rebuild = vi.fn();
    element.addEventListener("ll-rebuild", rebuild);

    element.setConfig({ template: "remote_tile" });
    answer.reject(new Error("Unknown config specified"));

    await vi.waitFor(() => expect(rebuild).toHaveBeenCalledTimes(1));
    expect(createCardElement).not.toHaveBeenCalled();

    // The rebuilt card throws, and Home Assistant shows the message
    expect(() =>
      document.createElement("streamline-card").setConfig({ template: "remote_tile" }),
    ).toThrow(
      'the templates dashboard "typo-templates" could not be read (Unknown config specified)',
    );
  });

  it("lets the visual editor wait for the templates dashboard", async () => {
    const answer = deferred();
    useDashboard("slow-templates", () => answer.promise);
    const editor = document.createElement("streamline-card-editor");

    expect(() =>
      editor.setConfig({ template: "slow_tile", type: "custom:streamline-card" }),
    ).not.toThrow();
    answer.resolve({ streamline_templates: { slow_tile: tile } });

    await vi.waitFor(() => expect(editor._config.template).toBe("slow_tile"));
    expect(editor.getVariablesForTemplate("slow_tile")).toEqual(["entity", "name"]);
  });

  it("finds a template declared by a template card on the templates dashboard", async () => {
    useDashboard("card-templates", () =>
      Promise.resolve({
        views: [
          { cards: [{ ...tile, name: "card_tile", type: "custom:streamline-template-card" }] },
        ],
      }),
    );
    await loadDashboardTemplates("card-templates");
    const parent = document.createElement("div");
    const element = document.createElement("streamline-card");
    parent.appendChild(element);

    element.setConfig({ template: "card_tile", variables: { entity: "light.kitchen" } });

    await vi.waitFor(() => expect(createCardElement).toHaveBeenCalledTimes(1));
    expect(createCardElement).toHaveBeenCalledWith({
      entity: "light.kitchen",
      name: "Default name",
      type: "tile",
    });
  });
});

describe("Template card", () => {
  beforeEach(() => {
    createCardElement.mockClear();
  });

  it("renders its own template with the default and preview variables", () => {
    const element = document.createElement("streamline-template-card");

    element.setConfig({
      ...tile,
      name: "my_tile",
      preview_variables: { entity: "sensor.temperature" },
      type: "custom:streamline-template-card",
    });

    expect(createCardElement).toHaveBeenCalledWith({
      entity: "sensor.temperature",
      name: "Default name",
      type: "tile",
    });
  });

  it("recreates the previewed card when the template changes its card type", () => {
    const element = document.createElement("streamline-template-card");

    element.setConfig({ card: { type: "tile" }, name: "switching" });
    element.setConfig({ card: { content: "Hello", type: "markdown" }, name: "switching" });

    expect(createCardElement).toHaveBeenCalledTimes(2);
    expect(createCardElement).toHaveBeenLastCalledWith({ content: "Hello", type: "markdown" });
  });

  it("refuses a template card without a name or without a body", () => {
    const element = document.createElement("streamline-template-card");

    expect(() => element.setConfig({ card: { type: "tile" } })).toThrow("needs a name");
    expect(() => element.setConfig({ name: "empty" })).toThrow(
      "You should define either a card, an element or a badge in the template",
    );
  });

  it("has no visual editor, so Home Assistant shows its YAML editor with a preview", () => {
    const TemplateCard = customElements.get("streamline-template-card");

    expect(TemplateCard.getConfigElement).toBeUndefined();
    expect(TemplateCard.getStubConfig().name).toBe("my_template");
  });
});
