import type { CSSProperties } from "react";
import { ChromaFlow, Dither, ImageTexture, Shader } from "shaders/react";

/** Dithered sky layer for `HeroPillNav`. Lazy-loaded: it pulls in three.js. */
const HeroPillSkyShader = ({
  src,
  style,
}: {
  src: string;
  style: CSSProperties;
}) => (
  <Shader className="sky" style={style}>
    <ChromaFlow
      baseColor="#ffffff"
      downColor="#ffffff"
      id="idmostv5d9xi2rmvn45"
      intensity={0.6}
      leftColor="#ffffff"
      momentum={60}
      radius={2.9}
      rightColor="#ffffff"
      upColor="#ffffff"
      visible={false}
    />

    <ImageTexture id="heroPillImage" url={src} />

    {/* Explicit ids: React useId() fallback yields `__` GLSL names that fail on Safari. */}
    <Dither
      colorA="#2e73b3"
      colorB="#c3d5e3"
      id="heroPillDither"
      pattern="bayer8"
      pixelSize={2}
      threshold={{
        channel: "alpha",

        inputMax: 1,

        inputMin: 0,

        outputMax: 1,

        outputMin: 0,

        source: "idmostv5d9xi2rmvn45",

        type: "map",
      }}
    />
  </Shader>
);

export default HeroPillSkyShader;
