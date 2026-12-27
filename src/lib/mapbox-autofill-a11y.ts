/**
 * Callback ref for an `<input>` wrapped in Mapbox `AddressAutofill`.
 *
 * Mapbox turns the input into a `role="combobox"` and toggles `aria-expanded`
 * when its results open or close, but never sets the initial value, so axe
 * reports `aria-required-attr` until the user types. Set it imperatively
 * (not as a JSX prop: on a plain textbox `aria-expanded` is invalid, and
 * Mapbox owns the attribute after this).
 */
export const setInitialComboboxExpanded = (
  input: HTMLInputElement | null
): void => {
  if (input && !input.hasAttribute("aria-expanded")) {
    input.setAttribute("aria-expanded", "false");
  }
};
