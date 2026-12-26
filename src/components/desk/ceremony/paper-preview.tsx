import { useLayoutEffect, useRef, useState } from "react";

import type { Ceremony } from "../../../lib/ceremony";
import { CeremonyDocument } from "./ceremony-document";

/** CSS draws 96 px to the inch, on screen and in print. */
const CSS_PX_PER_INCH = 96;
const SHEET_WIDTH_IN = 8.5;
/** Same margin as the print stylesheet's @page rule. */
const PRINT_MARGIN_IN = 0.75;
const SHEET_HEIGHT_IN = 11;
const PRINTABLE_HEIGHT_PX =
  (SHEET_HEIGHT_IN - PRINT_MARGIN_IN * 2) * CSS_PX_PER_INCH;
const SHEET_WIDTH_PX = SHEET_WIDTH_IN * CSS_PX_PER_INCH;

/**
 * A true-size US Letter sheet (8.5 × 11 in, 0.75 in margins, like the
 * printout), scaled down to fit the column. Lines mark where pages break.
 */
export const PaperPreview = ({ ceremony }: { ceremony: Ceremony }) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const docRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [pages, setPages] = useState(1);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const doc = docRef.current;
    if (!(frame && doc)) {
      return;
    }
    const measure = () => {
      const styles = getComputedStyle(frame);
      const inner =
        frame.clientWidth -
        Number.parseFloat(styles.paddingLeft) -
        Number.parseFloat(styles.paddingRight);
      setScale(Math.min(1, inner / SHEET_WIDTH_PX));
      // offsetHeight is in the sheet's own (unscaled) pixels.
      setPages(Math.max(1, Math.ceil(doc.offsetHeight / PRINTABLE_HEIGHT_PX)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(doc);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="ceremony-paper" ref={frameRef}>
      <p className="ceremony-paper__caption">
        Letter, 8.5 × 11 in · {pages} {pages === 1 ? "page" : "pages"}
      </p>
      <div className="ceremony-sheet" style={{ zoom: scale }}>
        <div className="ceremony-sheet__content" ref={docRef}>
          <CeremonyDocument ceremony={ceremony} />
        </div>
      </div>
    </div>
  );
};
