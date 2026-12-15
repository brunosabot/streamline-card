import "../streamline-card-editor";
import { describe, expect, it, vi } from "vitest";

vi.mock("../getLovelace-helper");

/**
 * Feature request #123: Home Assistant Area selector for template variables
 * https://github.com/brunosabot/streamline-card/issues/123
 *
 * The visual editor already offers an entity, icon or boolean selector for the variables whose name
 * contains `entity`, `icon` or `bool`. A variable whose name contains `area` gets the native area
 * selector, so a room template can be configured without typing an area id.
 */
const schemaOf = (variable) =>
  customElements.get("streamline-card-editor").getVariableSchema(variable);

describe("Issue #123 - area selector in the visual editor", () => {
  it("uses the area selector for a variable named area", () => {
    expect(schemaOf("area")).toEqual({ name: "area", selector: { area: {} } });
  });

  it("matches the name in any case and inside a longer name", () => {
    expect(schemaOf("Room_Area")).toEqual({ name: "Room_Area", selector: { area: {} } });
  });

  it("keeps the entity, icon and boolean selectors", () => {
    expect(schemaOf("light_entity").selector).toEqual({ entity: {} });
    expect(schemaOf("light_icon").selector).toEqual({ icon: {} });
    expect(schemaOf("is_bool").selector).toEqual({ boolean: {} });
  });

  it("keeps an entity variable that also names an area as an entity", () => {
    expect(schemaOf("area_entity").selector).toEqual({ entity: {} });
  });

  it("keeps the text selector for any other name", () => {
    expect(schemaOf("title")).toEqual({ name: "title", selector: { text: {} } });
  });
});
