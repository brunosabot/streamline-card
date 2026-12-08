import deepEqual from "./deepEqual-helper";

/**
 * Templates that live in another dashboard instead of in a file under `www`.
 *
 * Home Assistant serves everything under `/config/www` without a login, while
 * a dashboard config is only sent over the authenticated websocket
 * (`lovelace/config`). A dashboard that sets
 * `streamline_templates_dashboard: <url_path>` takes its templates from that
 * dashboard. A dashboard declares templates in two ways, both read here:
 *  - the `streamline_templates` block at the top of its config
 *  - `custom:streamline-template-card` cards anywhere in its views, which
 *    also preview the template in the card editor
 */

export const TEMPLATE_CARD_TYPE = "custom:streamline-template-card";

const collectedCache = new WeakMap();
const sources = new Map();

export const templateFromCard = (cardConfig) => {
  const template = {};

  ["default", "card", "element", "badge"].forEach((key) => {
    if (cardConfig[key] !== undefined) {
      template[key] = cardConfig[key];
    }
  });

  return template;
};

const visit = (node, templates) => {
  if (Array.isArray(node)) {
    node.forEach((item) => visit(item, templates));
    return;
  }

  if (node === null || typeof node !== "object") {
    return;
  }

  if (node.type === TEMPLATE_CARD_TYPE) {
    // A template body is not searched: a template can't declare another one
    if (typeof node.name === "string" && node.name !== "") {
      templates[node.name] = templateFromCard(node);
    }
    return;
  }

  Object.values(node).forEach((value) => visit(value, templates));
};

/**
 * All templates a dashboard config declares. A template card wins over an
 * entry of the same name in the `streamline_templates` block.
 */
export const collectTemplates = (config) => {
  if (config === null || typeof config !== "object") {
    return {};
  }

  if (collectedCache.has(config) === false) {
    const templates = { ...config.streamline_templates };
    visit(config.views, templates);
    collectedCache.set(config, templates);
  }

  return collectedCache.get(config);
};

export const getTemplatesDashboard = (config) => {
  const urlPath = config?.streamline_templates_dashboard;

  return typeof urlPath === "string" && urlPath !== "" ? urlPath : undefined;
};

/* The dashboard that names a templates dashboard was itself loaded over this connection,
   so the connection is in place before any of its cards asks for templates. */
const findHass = () =>
  document.querySelector("home-assistant")?.hass ?? document.querySelector("hc-main")?.hass;

const fetchTemplates = async (urlPath) => {
  const hass = findHass();
  if (typeof hass?.callWS !== "function") {
    throw new Error("no Home Assistant connection");
  }

  const config = await hass.callWS({ type: "lovelace/config", url_path: urlPath });

  return collectTemplates(config);
};

const describeError = (error) => error?.message ?? String(error);

const warn = (urlPath, error) => {
  // eslint-disable-next-line no-console
  console.warn(
    `[streamline-card] Could not load templates from dashboard "${urlPath}": ${describeError(error)}`,
  );
};

const refresh = async (urlPath, source) => {
  source.revision += 1;
  const { revision } = source;

  try {
    const templates = await fetchTemplates(urlPath);

    // Two saves in a row: only the newest read counts
    if (revision !== source.revision) {
      return;
    }

    source.error = undefined;
    if (deepEqual(source.templates, templates) === false) {
      source.templates = templates;
      window.dispatchEvent(
        new CustomEvent("streamline-templates-updated", { detail: { urlPath } }),
      );
    }
  } catch (error) {
    if (revision === source.revision) {
      source.error = describeError(error);
    }
    warn(urlPath, error);
  }
};

const subscribe = async (urlPath, source) => {
  try {
    await findHass()?.connection?.subscribeEvents((event) => {
      if (event?.data?.url_path === urlPath) {
        refresh(urlPath, source);
      }
    }, "lovelace_updated");
  } catch (error) {
    warn(urlPath, error);
  }
};

export const getDashboardTemplates = (urlPath) => sources.get(urlPath)?.templates ?? {};

export const getDashboardError = (urlPath) => sources.get(urlPath)?.error;

export const isDashboardSettled = (urlPath) => sources.get(urlPath)?.settled === true;

/**
 * Loads the templates of another dashboard once and keeps them current when
 * that dashboard is saved. The promise always resolves: a dashboard that can't
 * be read gives no templates, and `getDashboardError` tells why.
 */
export const loadDashboardTemplates = (urlPath) => {
  let source = sources.get(urlPath);

  if (source === undefined) {
    source = { error: undefined, promise: null, revision: 0, settled: false, templates: {} };
    sources.set(urlPath, source);

    const current = source;
    current.promise = fetchTemplates(urlPath)
      .then(
        (templates) => {
          current.templates = templates;
        },
        (error) => {
          current.error = describeError(error);
          warn(urlPath, error);
        },
      )
      .then(() => {
        current.settled = true;
        subscribe(urlPath, current);

        return true;
      });
  }

  return source.promise;
};
