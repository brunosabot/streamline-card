import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const tile = { entity: "[[entity]]", type: "tile" };

const mountHass = (callWS) => {
  const listeners = [];
  const root = document.createElement("home-assistant");
  root.hass = {
    callWS,
    connection: {
      subscribeEvents: vi.fn((callback) => {
        listeners.push(callback);

        return Promise.resolve(() => undefined);
      }),
    },
  };
  document.body.appendChild(root);

  return (urlPath) => listeners.forEach((callback) => callback({ data: { url_path: urlPath } }));
};

// The module keeps one source per dashboard for the page's lifetime
const importFresh = () => {
  vi.resetModules();

  return import("./dashboardTemplates");
};

const templateCard = (name, extra = {}) => ({
  card: tile,
  name,
  type: "custom:streamline-template-card",
  ...extra,
});

describe("collectTemplates", () => {
  it("returns nothing for a missing config", async () => {
    const { collectTemplates } = await importFresh();

    expect(collectTemplates(undefined)).toEqual({});
    expect(collectTemplates(null)).toEqual({});
    expect(collectTemplates({})).toEqual({});
  });

  it("reads the block and template cards in views, sections and nested cards", async () => {
    const { collectTemplates } = await importFresh();
    const config = {
      streamline_templates: { from_block: { card: tile } },
      views: [
        { cards: [templateCard("in_view", { default: [{ entity: "sun.sun" }] })] },
        { sections: [{ cards: [{ type: "heading" }, templateCard("in_section")] }] },
        { cards: [{ cards: [{ card: templateCard("nested") }], type: "vertical-stack" }] },
      ],
    };

    expect(collectTemplates(config)).toEqual({
      from_block: { card: tile },
      in_section: { card: tile },
      in_view: { card: tile, default: [{ entity: "sun.sun" }] },
      nested: { card: tile },
    });
  });

  it("keeps only the template keys, skips unnamed cards and template bodies", async () => {
    const { collectTemplates } = await importFresh();
    const config = {
      views: [
        {
          cards: [
            { card: tile, type: "custom:streamline-template-card" },
            templateCard("clean", {
              grid_options: { columns: 12 },
              preview_variables: { answer: 1 },
            }),
            templateCard("outer", { card: { cards: [templateCard("inner")], type: "grid" } }),
          ],
        },
      ],
    };

    expect(Object.keys(collectTemplates(config))).toEqual(["clean", "outer"]);
    expect(collectTemplates(config).clean).toEqual({ card: tile });
  });

  it("lets a template card win over the block and caches per config object", async () => {
    const { collectTemplates } = await importFresh();
    const config = {
      streamline_templates: { same: { card: { type: "markdown" } } },
      views: [{ cards: [templateCard("same")] }],
    };

    const first = collectTemplates(config);

    expect(first.same).toEqual({ card: tile });
    expect(collectTemplates(config)).toBe(first);
  });
});

describe("getTemplatesDashboard", () => {
  it("accepts a non-empty string only", async () => {
    const { getTemplatesDashboard } = await importFresh();

    expect(getTemplatesDashboard({ streamline_templates_dashboard: "templates" })).toBe(
      "templates",
    );
    expect(getTemplatesDashboard({ streamline_templates_dashboard: "" })).toBeUndefined();
    expect(getTemplatesDashboard({ streamline_templates_dashboard: 1 })).toBeUndefined();
    expect(getTemplatesDashboard({})).toBeUndefined();
    expect(getTemplatesDashboard(undefined)).toBeUndefined();
  });
});

describe("loadDashboardTemplates", () => {
  let callWS = null;

  beforeEach(() => {
    callWS = vi.fn(() =>
      Promise.resolve({ streamline_templates: { remote_tile: { card: tile } } }),
    );
  });

  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("reads the streamline_templates block of that dashboard over the websocket, once", async () => {
    mountHass(callWS);
    const { getDashboardTemplates, isDashboardSettled, loadDashboardTemplates } =
      await importFresh();

    expect(isDashboardSettled("my-templates")).toBe(false);

    await Promise.all([
      loadDashboardTemplates("my-templates"),
      loadDashboardTemplates("my-templates"),
    ]);

    expect(callWS).toHaveBeenCalledTimes(1);
    expect(callWS).toHaveBeenCalledWith({ type: "lovelace/config", url_path: "my-templates" });
    expect(isDashboardSettled("my-templates")).toBe(true);
    expect(getDashboardTemplates("my-templates")).toEqual({ remote_tile: { card: tile } });
  });

  it("reads template cards of that dashboard too", async () => {
    mountHass(vi.fn(() => Promise.resolve({ views: [{ cards: [templateCard("card_tile")] }] })));
    const { getDashboardTemplates, loadDashboardTemplates } = await importFresh();

    await loadDashboardTemplates("my-templates");

    expect(getDashboardTemplates("my-templates")).toEqual({ card_tile: { card: tile } });
  });

  it("settles without templates and keeps the reason when the dashboard can't be read", async () => {
    mountHass(vi.fn(() => Promise.reject(new Error("Unknown config specified"))));
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { getDashboardError, getDashboardTemplates, isDashboardSettled, loadDashboardTemplates } =
      await importFresh();

    await expect(loadDashboardTemplates("typo")).resolves.toBe(true);

    expect(isDashboardSettled("typo")).toBe(true);
    expect(getDashboardTemplates("typo")).toEqual({});
    expect(getDashboardError("typo")).toBe("Unknown config specified");
    expect(warning).toHaveBeenCalledTimes(1);
  });

  it("reports a missing connection as the reason", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { getDashboardError, loadDashboardTemplates } = await importFresh();

    await loadDashboardTemplates("my-templates");

    expect(getDashboardError("my-templates")).toBe("no Home Assistant connection");
  });

  it("reloads when that dashboard is saved and announces only a change", async () => {
    const save = mountHass(callWS);
    const { getDashboardTemplates, loadDashboardTemplates } = await importFresh();
    await loadDashboardTemplates("my-templates");
    await vi.waitFor(() =>
      expect(
        document.querySelector("home-assistant").hass.connection.subscribeEvents,
      ).toHaveBeenCalled(),
    );

    const updated = vi.fn();
    window.addEventListener("streamline-templates-updated", updated);

    save("other-dashboard");
    save("my-templates");
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(2));
    expect(updated).not.toHaveBeenCalled();

    callWS.mockImplementation(() =>
      Promise.resolve({ streamline_templates: { changed_tile: { card: tile } } }),
    );
    save("my-templates");
    await vi.waitFor(() => expect(updated).toHaveBeenCalledTimes(1));

    expect(getDashboardTemplates("my-templates")).toEqual({ changed_tile: { card: tile } });
    window.removeEventListener("streamline-templates-updated", updated);
  });

  it("keeps the newest of two quick saves even when the older read answers last", async () => {
    const save = mountHass(callWS);
    const { getDashboardTemplates, loadDashboardTemplates } = await importFresh();
    await loadDashboardTemplates("my-templates");
    await vi.waitFor(() =>
      expect(
        document.querySelector("home-assistant").hass.connection.subscribeEvents,
      ).toHaveBeenCalled(),
    );

    let answerOld = null;
    callWS.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerOld = () => resolve({ streamline_templates: { old_tile: { card: tile } } });
        }),
    );
    callWS.mockImplementationOnce(() =>
      Promise.resolve({ streamline_templates: { new_tile: { card: tile } } }),
    );

    save("my-templates");
    save("my-templates");
    await vi.waitFor(() =>
      expect(getDashboardTemplates("my-templates")).toEqual({ new_tile: { card: tile } }),
    );

    answerOld();
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });

    expect(getDashboardTemplates("my-templates")).toEqual({ new_tile: { card: tile } });
  });
});
