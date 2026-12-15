import { templateFromCard } from "./dashboardTemplates";

const stubConfig = () => ({
  card: { entity: "[[entity]]", type: "tile" },
  default: [{ entity: "sun.sun" }],
  name: "my_template",
});

const initOwnTemplate = (card) => {
  card._templatesDashboard = undefined;
  card._inlineTemplates = {};
  card._templateConfig = templateFromCard(card._definition);
  card._templates = { [card._definition.name]: card._templateConfig };

  return card.validateTemplate();
};

const applyDefinition = (card, config) => {
  if (typeof config.name !== "string" || config.name === "") {
    throw new Error("[Streamline Card] A template card needs a name");
  }

  card._definition = config;
  card._originalConfig = {
    template: config.name,
    variables: config.preview_variables ?? {},
  };
  card.initTemplates();

  if (card._card === undefined) {
    return card.initCard();
  }

  const previousType = card._config?.type;
  if (card.parseConfig() === false) {
    return undefined;
  }

  if (card._config.type !== previousType) {
    // Another card type needs another element, a config update is not enough
    card._shadow.removeChild(card._card);
    card._card = undefined;
    return card.initCard();
  }

  return card.queueUpdate("config");
};

/**
 * A template declared as a card. Placed on a dashboard it is found by
 * `collectTemplates`, and it renders itself with its default variables (plus
 * `preview_variables`), so the dashboard card editor previews the template
 * while it is edited.
 */
export default function defineTemplateCard(StreamlineCard) {
  class StreamlineTemplateCard extends StreamlineCard {
    _definition = undefined;

    // No visual editor: Home Assistant falls back to its YAML editor with preview
    static getConfigElement = undefined;

    static getStubConfig() {
      return stubConfig();
    }

    // Its own definition is the only source, so it is ready once it has one
    areTemplatesReady() {
      return this._definition !== undefined;
    }

    initTemplates() {
      return initOwnTemplate(this);
    }

    setConfig(config) {
      return applyDefinition(this, config);
    }
  }

  customElements.define("streamline-template-card", StreamlineTemplateCard);

  return StreamlineTemplateCard;
}
