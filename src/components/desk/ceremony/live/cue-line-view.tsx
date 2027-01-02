import { NodeViewContent, NodeViewWrapper } from "@tiptap/react";
import type { ReactNodeViewProps } from "@tiptap/react";

import {
  DEFAULT_CUE_COLOR,
  isCeremonyColor,
} from "../../../../lib/ceremony-text";
import { ColorMenu } from "./color-menu";

/** A cue line inside the script: a "Cue" label, a color menu, then its words. */
export const CueLineView = ({ node, updateAttributes }: ReactNodeViewProps) => {
  const color = isCeremonyColor(node.attrs.color)
    ? node.attrs.color
    : DEFAULT_CUE_COLOR;
  return (
    <NodeViewWrapper
      className="live-cue-line ceremony-doc__cue"
      data-color={color}
    >
      <div className="live-cue-line__tools" contentEditable={false}>
        <strong>Cue</strong>
        <ColorMenu
          label="Cue color"
          onPick={(picked) =>
            updateAttributes({ color: picked || DEFAULT_CUE_COLOR })
          }
          value={color}
        />
      </div>
      <NodeViewContent className="live-cue-line__text" />
    </NodeViewWrapper>
  );
};
