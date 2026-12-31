import WaDropdownItem from "@awesome.me/webawesome/dist/react/dropdown-item/index.js";
import WaDropdown from "@awesome.me/webawesome/dist/react/dropdown/index.js";

import "@awesome.me/webawesome/dist/styles/themes/default.css";
import { Check } from "iconoir-react";
import type { ReactNode } from "react";

import type { CeremonyColor } from "../../../../lib/ceremony-text";
import {
  CEREMONY_COLORS,
  COLOR_LABELS,
  isCeremonyColor,
} from "../../../../lib/ceremony-text";

/** What the "no color" row does: none at all, or take the mark away. */
export const NO_COLOR = "";

export interface ColorMenuProps {
  /** Shown in the trigger and read out by screen readers. */
  label: string;
  /** Adds a first row that clears the color, with this text. */
  noneLabel?: string;
  onOpenChange?: (open: boolean) => void;
  onPick: (color: CeremonyColor | typeof NO_COLOR) => void;
  /** Extra content for the trigger, such as an icon. Replaces the dot. */
  trigger?: ReactNode;
  /** Trigger text next to the dot. Omit for a dot-only trigger. */
  triggerText?: string;
  value: string;
}

/** A check mark after the color in use. */
const Picked = ({ on }: { on: boolean }) =>
  on ? (
    <span className="live-color-menu__picked" slot="details">
      <Check aria-hidden height={14} width={14} />
      <span className="ceremony-visually-hidden">(current)</span>
    </span>
  ) : null;

/**
 * A color picker as a dropdown: the trigger shows the current color, and the
 * menu lists every color by name with its dot. Built on Web Awesome's
 * dropdown, so it has keyboard support (arrows, Enter, Escape).
 */
export const ColorMenu = ({
  label,
  noneLabel,
  onOpenChange,
  onPick,
  trigger,
  triggerText,
  value,
}: ColorMenuProps) => {
  const current = isCeremonyColor(value) ? value : NO_COLOR;
  return (
    <WaDropdown
      className="live-color-menu"
      onWaAfterHide={() => onOpenChange?.(false)}
      onWaSelect={(event) => {
        // React sets `value` as a property, not an attribute, so read the
        // property: getAttribute("value") is always null here.
        const { item } = event.detail;
        const picked =
          "value" in item && typeof item.value === "string" ? item.value : "";
        onPick(isCeremonyColor(picked) ? picked : NO_COLOR);
      }}
      onWaShow={() => onOpenChange?.(true)}
      placement="bottom-start"
      size="small"
    >
      <button
        aria-label={label}
        className="live-color-menu__trigger"
        // Pressing the trigger must not take the caret out of the text.
        onMouseDown={(event) => event.preventDefault()}
        slot="trigger"
        title={label}
        type="button"
      >
        {trigger ?? (
          <span
            aria-hidden
            className={`live-swatch${current ? "" : " is-none"}`}
            data-color={current || undefined}
          />
        )}
        {triggerText ? <span>{triggerText}</span> : null}
      </button>
      {noneLabel ? (
        <WaDropdownItem value={NO_COLOR}>
          <span aria-hidden className="live-swatch is-none" slot="icon" />
          {noneLabel}
          <Picked on={current === NO_COLOR} />
        </WaDropdownItem>
      ) : null}
      {CEREMONY_COLORS.map((color) => (
        <WaDropdownItem key={color} value={color}>
          <span
            aria-hidden
            className="live-swatch"
            data-color={color}
            slot="icon"
          />
          {COLOR_LABELS[color]}
          <Picked on={current === color} />
        </WaDropdownItem>
      ))}
    </WaDropdown>
  );
};
