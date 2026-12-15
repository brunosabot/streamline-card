import { describe, expect, it } from "vitest";
import hacs from "../../hacs.json";

/**
 * Regression test for issue #159: the templates file is deleted by an update
 * https://github.com/brunosabot/streamline-card/issues/159
 *
 * Bug: the Home Assistant marketplace (like HACS) empties the card's folder on every update and only
 * writes the files of the release, so a streamline_templates.yaml stored in that folder was lost.
 *
 * Expected: hacs.json declares that file as persistent: the marketplace moves it aside before the
 * download and puts it back afterwards.
 */
describe("Issue #159 - the templates file survives an update", () => {
  it("keeps streamline_templates.yaml across updates", () => {
    expect(hacs.persistent_directory).toBe("streamline_templates.yaml");
  });
});
