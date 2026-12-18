import { Codeicons } from "images";

// The arrow which says which way a call -- or an edge -- points: right when the node at its left makes the call, left
// when that node receives it. Codicons rather than the text glyphs they replace, which the font draws too thinly to read
// at this size. They are drawn on a 16-unit grid, so the viewBox is what lets Popup.css size them with the text: without
// it the paths keep their own size whatever the CSS says. The label is for assistive technology, which has no arrow to
// read out of an SVG.
export const arrowRight = <Codeicons.SvgArrowRight viewBox="0 0 16 16" role="img" aria-label="calls" />;
export const arrowLeft = <Codeicons.SvgArrowLeft viewBox="0 0 16 16" role="img" aria-label="called by" />;
