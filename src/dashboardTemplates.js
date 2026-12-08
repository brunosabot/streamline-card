import deepEqual from "./deepEqual-helper";

/**
 * Templates that live in another dashboard instead of in a file under `www`.
 *
 * Home Assistant serves everything under `/config/www` without a login, while
 * a dashboard config is only sent over the authenticated websocket
 * (`lovelace/config`). A dashboard that sets
 * `streamline_templates_dashboard: <url_path>` takes its templates from the
 * `streamline_templates` block of that dashboard.
 */

const sources = new Map();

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

  return { ...config?.streamline_templates };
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
