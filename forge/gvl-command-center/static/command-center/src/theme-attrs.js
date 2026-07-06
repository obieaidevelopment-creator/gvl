// Static ADS light theme for the Forge Custom UI iframe.
//
// @atlaskit/tokens token() compiles to bare `var(--ds-*)` references with NO fallback.
// setGlobalTheme() is supposed to inject those custom properties at runtime, but its
// dynamic theme-loading does not take effect inside the Forge Custom UI iframe — so the
// vars are absent and every token()-based background / border / shadow / lozenge-fill
// collapses to nothing (text survives on the inherited colour). See gvl-visual-gate.
//
// Fix: the light custom-property values are bundled statically (src/ads-theme-light.css,
// imported via base.css), scoped to these <html> attributes. Setting them on the live
// document guarantees the vars resolve regardless of setGlobalTheme. Imported by both
// entry points (main.jsx, gadgets/main.jsx) before first render.
const el = typeof document !== 'undefined' ? document.documentElement : null;
if (el) {
  el.setAttribute('data-color-mode', 'light');
  el.setAttribute('data-theme', 'dark:dark light:light spacing:spacing typography:typography motion:motion');
}
