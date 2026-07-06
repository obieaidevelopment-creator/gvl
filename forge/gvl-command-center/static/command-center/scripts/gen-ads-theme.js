// Regenerates src/ads-theme-light.css — the static ADS light-theme custom properties
// bundled for the Forge Custom UI iframe (where setGlobalTheme's runtime theme-loading
// does not apply). Run from static/command-center:  node scripts/gen-ads-theme.js
const fs = require('fs');
const path = require('path');
const { getThemeStyles } = require('@atlaskit/tokens');

Promise.resolve(getThemeStyles({ colorMode: 'light' }))
  .then((styles) => {
    const header =
      '/* AUTO-GENERATED ADS light-theme custom properties (@atlaskit/tokens getThemeStyles).\n' +
      ' * Statically injected because setGlobalTheme dynamic theme-loading does not apply inside\n' +
      ' * the Forge Custom UI iframe — without these, token() var(--ds-*) refs collapse (no borders/bg).\n' +
      ' * Regenerate: node scripts/gen-ads-theme.js. Do not hand-edit. */\n';
    const css = header + styles.map((s) => s.css).join('\n\n');
    const out = path.join(__dirname, '..', 'src', 'ads-theme-light.css');
    fs.writeFileSync(out, css);
    // eslint-disable-next-line no-console
    console.log('wrote', out, css.length, 'chars (blocks:', styles.map((s) => s.id).join('+') + ')');
  })
  .catch((e) => {
    // eslint-disable-next-line no-console
    console.error(e);
    process.exit(1);
  });
