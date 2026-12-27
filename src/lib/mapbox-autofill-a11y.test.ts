import { describe, expect, it } from "vitest";

import { setInitialComboboxExpanded } from "./mapbox-autofill-a11y";

describe(setInitialComboboxExpanded, () => {
  it("sets aria-expanded=false when Mapbox has not set it", () => {
    const input = document.createElement("input");
    setInitialComboboxExpanded(input);

    expect(input.getAttribute("aria-expanded")).toBe("false");
  });

  it("leaves a value Mapbox already set", () => {
    const input = document.createElement("input");
    input.setAttribute("aria-expanded", "true");
    setInitialComboboxExpanded(input);

    expect(input.getAttribute("aria-expanded")).toBe("true");
  });

  it("ignores a detached ref", () => {
    expect(() => setInitialComboboxExpanded(null)).not.toThrow();
  });
});
