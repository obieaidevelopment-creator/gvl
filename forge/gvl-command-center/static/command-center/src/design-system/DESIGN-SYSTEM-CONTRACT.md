# Command Center design-system — interface contract

Snapshot of the public surface exported by `src/design-system/index.js` **as the code
currently renders** (branch `feat/t035-cc-redesign`). Gadget/console agents build against
this contract, not the component internals. Every value below (radius, weight, colour token,
default, accepted enum) is read from the source, not from the mockup or the §4 spec — where
the two differ, the code wins here.

All colours resolve through `@atlaskit/tokens` `token()`; call **`initTheme()` once** (light
mode) before rendering anything, or token colours are unresolved.

## Two conventions that bite

**Intent vocabulary is a closed set.** `intentColor(intent)` (`tokens.js`) only knows
`success | warning | danger | neutral | link`. **Anything else — including `caution`, `info`,
`undefined` — silently falls back to `neutral`** (`color.text.subtle`). The mockup/§3 say
"caution"; the code wants **`warning`**. Pass `warning`, never `caution`.

| intent | resolves to |
|---|---|
| `success` | `color.text.success` |
| `warning` | `color.text.warning` |
| `danger` | `color.text.danger` |
| `link` | `color.link` |
| `neutral` / anything unrecognised | `color.text.subtle` |

**Honest-data (§0.3) behaviour differs per component** — noted in each "renders as":
- Guard to `"—"` on null/non-finite: `formatValue`, `RatioTile`, `ComparisonStat` chips.
- **Does NOT guard:** `ProgressRing` renders a confident **`0%`** for a non-finite `pct`
  (`Number.isFinite(pct) ? pct : 0`). Callers must guard before passing.
- Pass-through (no internal formatting; caller pre-formats): `KpiStat.value`,
  `ChartCard.title`/`children`, `Lozenge.children`, `DataList` item fields.

---

## Non-component exports

### `initTheme()`
`async () => void`. No args. Side-effect only: `setGlobalTheme({ colorMode: 'light' })`.
Await it once at app start before rendering token-styled components.

### `chartPalette`
`string[]` — 6 resolved categorical series colours, in order: chart blue, green, purple,
orange, teal, magenta (all `color.chart.*.bold`). Renders as: series palette for multi-series charts.

### `intentColor(intent)`
`(intent: string) => string`. Returns a resolved token colour for the intent (table above);
unknown → neutral. Never throws.

### `surface`
Object of resolved token colours used across primitives:

| key | token |
|---|---|
| `surface.card` | `elevation.surface.raised` |
| `surface.text` | `color.text` |
| `surface.subtext` | `color.text.subtle` |
| `surface.border` | `color.border` |
| `surface.link` | `color.link` |

### `formatValue(value, opts?)`
`(value: number, opts?) => string`. Canonical number formatter for all KPI primitives.

| opt | type | default | effect |
|---|---|---|---|
| `prefix` | string | `''` | prepended |
| `suffix` | string | — | if set, `" " + suffix` appended |
| `unit` | string | `''` | appended (unless `percent`) |
| `percent` | boolean | `false` | appends `%` (does NOT multiply) |
| `decimals` | number | — | fixed decimal places |
| `abbreviate` | boolean | `false` | `k` ≥1 000, `M` ≥1 000 000, 1 dp, trims `.0` |

Renders as: `prefix + number + (percent?'%':unit) [+ ' ' + suffix]`.
**Non-finite `value` → `"—"`** (the honest-null glyph the tiles rely on).

---

## Components

Prop tables list `name · type · default`. `node` = any renderable React child. Props with no
default are effectively required unless marked `?`.

### `Lozenge`
| prop | type | default |
|---|---|---|
| `children` | node | — |
| `intent` | intent enum | `'neutral'` |

Renders as: inline uppercase pill — 11px/700, `intentColor(intent)` **text**, 1px
`color.border`, **no background fill**, radius **6**, padding 1×7. (Text-only colour; the fill
+ radius-3 mockup treatment is not yet applied.)

### `DrilldownLink`
| prop | type | default |
|---|---|---|
| `children` | node | — |
| `onClick` | function | — |

Renders as: transparent borderless `<button>`, `color.link` text, `font: inherit`, left-aligned. A clickable inline link.

### `KpiStat`
| prop | type | default |
|---|---|---|
| `value` | node (pre-formatted) | — |
| `label` | node | — |
| `sub` | node? | — |
| `delta` | `{ dir: 'up'\|'down', text: node }`? | — |
| `intent` | intent enum | `'neutral'` |

Renders as: white card (`surface.card`, 1px `color.border`, radius **12**, padding 14×16, **no
shadow**). Big value 28px/800 coloured by **`intentColor(intent)`** (intent tints the number
here). Optional delta = coloured text only (`▲` success / `▼` danger by `dir`) + `text`, no
chip background. Uppercase 11.5px subtle `label`; optional 11px subtle `sub`. `value` printed
as given — caller must `formatValue` it.

### `ProgressRing`
| prop | type | default |
|---|---|---|
| `pct` | number | — |
| `label` | node | — |
| `intent` | intent enum | `'neutral'` |

Renders as: 132×132 SVG stroke ring (track `color.border`, arc `intentColor(intent)`, 12px
stroke, rounded cap), centred `N%` (28px/800, intent colour) over `label` (11px subtle).
`role="img"`, aria `"{label}: {pct}%"`. `pct` clamped 0–100 and rounded.
**Honesty gap: non-finite `pct` renders `0%`, not `"—"` — guard upstream.** (SVG stroke ring,
not the mockup's conic disc.)

### `ChartCard`
| prop | type | default |
|---|---|---|
| `title` | node | — |
| `caption` | node? | — |
| `state` | `'ready'\|'loading'` | `'ready'` |
| `error` | string? | — |
| `onRetry` | function? | — |
| `isEmpty` | boolean | `false` |
| `emptyMessage` | string | `'No data'` |
| `actions` | node? | — |
| `children` | node | — |

Renders as: white card (`surface.card`, 1px `color.border`, radius **12**, padding 16, **no
shadow**). Header = `title` (`<h3>` 14px `color.text`) + optional `caption` (11.5px subtle) +
right-aligned `actions` slot. Body picks **one** by priority:
`error` → `ErrorState` · else `state==='loading'` → `Skeleton height=200` · else `isEmpty` →
`EmptyState emptyMessage` · else `children`. `title`/`children` are not formatted.

### `DataList`
| prop | type | default |
|---|---|---|
| `items` | `{ key, primary, secondary?, badge?, onDrill? }[]` | — |
| `emptyMessage` | string | `'No items'` |

Item shape: `key` (string, React key + assumed issue key) · `primary` (node) · `secondary?`
(node, right side, subtle + tabular) · `badge?` (node, right side, usually a `Lozenge`) ·
`onDrill?` (function — when present `primary` is wrapped in a `DrilldownLink`).
Renders as: `<ul>` of rows, each `primary` left / (`secondary` + `badge`) right, 1px
`color.border` divider between rows (none on last). Empty/missing `items` → `EmptyState` with `emptyMessage`.

### `ProgressBar`
| prop | type | default |
|---|---|---|
| `value` | number | — |
| `max` | number | `100` |
| `target` | number? | — |
| `intent` | intent enum | `'neutral'` |
| `label` | string? | — |
| `mode` | `'achieved'\|'remaining'` | `'achieved'` |

Renders as: `role="progressbar"` (aria value/min/max/label). 8px track (`color.border`), fill
width = clamped ratio, `intentColor(intent)`. Optional target tick (`color.text`) at
`target/max`. Right-aligned readout `formatValue(value) / formatValue(max)` (tabular).
`mode='remaining'` fills `(max−value)/max` instead.

### `ComparisonStat`
| prop | type | default |
|---|---|---|
| `value` | number | — |
| `label` | node | — |
| `sub` | node? | — |
| `unit` | string? | — |
| `comparisons` | `{ kind, value, goodWhen? }[]` | `[]` |

Comparison shape: `kind` (`'target'\|'previous'\|'baseline'` → labels "vs target/prev/baseline";
any other string used verbatim) · `value` (number, the baseline compared against) · `goodWhen?`
(`'higher'\|'lower'`, default `'higher'`).
Renders as: white card (`surface.card`, 1px `color.border`, radius **8**, `elevation.shadow.raised`,
padding 14×16). Uppercase 11px/700 subtlest `label`; value 28px/600 `color.text` via
`formatValue(value,{unit})`; optional `sub`; wrap of comparison chips. Each chip: **non-finite
or `0` baseline → `"—"` + kind label** (honest); else `▲/▼/→` + signed `%` + kind label,
coloured success/danger per `goodWhen` (neutral when equal).

### `StatGrid`
| prop | type | default |
|---|---|---|
| `items` | `KpiStat`-prop object`[]` | — |
| `columns` | number | `3` |

Renders as: CSS grid (`columns` cols, gap 12) of **`KpiStat` cards** — one per item, spread as
`<KpiStat {...item} />` (so each item takes `{ value, label, sub?, delta?, intent? }`).
Empty/missing `items` → `EmptyState "No data available"`. (Renders KpiStat cards, not the
mockup's inset `color.background.neutral` stat chips.)

### `BenchmarkBadge`
| prop | type | default |
|---|---|---|
| `tier` | `'elite'\|'high'\|'medium'\|'low'` | — |
| `label` | node? | — |

Renders as: a `Lozenge`. Intent from tier — `elite→success`, `high→link`, `medium→warning`,
`low→danger`, unknown→neutral. Text = `label` or capitalised `tier`.

### `TrendSparkline`
| prop | type | default |
|---|---|---|
| `data` | number[] | `[]` |
| `variant` | `'line'\|'area'\|'bar'` | `'line'` |
| `intent` | intent enum | `'link'` |
| `width` | number | `120` |
| `height` | number | `32` |
| `label` | string | `'trend'` |

Renders as: `role="img"` SVG. **<2 points → empty SVG (no line).** `bar` → bars
`color.chart.blue.bold`, last bar `intentColor(intent)`. `line`/`area` → area fill (opacity
0.24 area / 0.12 line) + 1.5px polyline + emphasised endpoint dot, all `intentColor(intent)`.
Faint dashed gridlines only when `height ≥ 60`. aria `"{label}: {n} points, up|down|flat"`.

### `GaugeTile`
| prop | type | default |
|---|---|---|
| `value` | number | — |
| `min` | number | `0` |
| `max` | number | `100` |
| `target` | number? | — |
| `zones` | `{ upTo, intent }[]`? | — |
| `variant` | `'halfDonut'\|'radial'\|'needle'` | `'halfDonut'` |
| `label` | node? | — |
| `intent` | intent enum? | falls back to `'link'` |

Zone shape: `upTo` (number, cumulative upper bound in value units) · `intent` (intent enum →
segment colour). Renders as: `role="img"` SVG gauge (halfDonut/needle 160×100; radial
140×140). Without `zones`: track `color.border` + value arc `intentColor(intent||'link')`. With
`zones`: coloured segments + a high-contrast value-marker tick (`color.text`). `needle` draws a
pointer line. Optional target tick (`color.text`). Centre value via `formatValue(value)`
(20px/800, fill colour) + optional `label`. aria `"{label}: {value} of {max}"`.

### `BulletChart`
| prop | type | default |
|---|---|---|
| `value` | number | — |
| `target` | number? | — |
| `max` | number? | `target*1.5` if finite, else `100` |
| `zones` | `{ upTo, intent }[]`? | — |
| `label` | node? | — |
| `intent` | intent enum | `'link'` |
| `width` | number | `200` |
| `height` | number | `40` |

Renders as: `role="img"` horizontal bullet SVG — background track (`color.border` @0.3),
optional faint zone bands (`intentColor(zone.intent)` @0.16), value bar (`intentColor(intent)`)
in the middle third, baseline (`color.border`), **target tick (`color.text`) only when `target`
is finite**. Text below: `formatValue(value) / label`. aria `"{label}: {value}, target {target}"`.

### `RatioTile`
| prop | type | default |
|---|---|---|
| `value` | number \| null | — |
| `total` | number \| null | — |
| `label` | node | — |
| `sublabels` | `{ value?, total? }`? | — |

Renders as: `role="img"` 120×120 donut ring (track `color.border`, arc `color.link`). Centre =
`pct%` (20px/700). **Honest null (T-030c): if `value` OR `total` is null/undefined the centre
shows `"—"`** in subtle colour, not `0%`. `total===0` → `0%` (no divide). pct clamped ≤100.
Below the ring: `value` and `total` numerics via `formatValue` (each `"—"` when non-finite) with
optional `sublabels.value` / `sublabels.total` captions. aria `"{label}: {value} of {total}"`.

### `MiniBar`
| prop | type | default |
|---|---|---|
| `data` | number[] | `[]` |
| `intent` | intent enum | `'link'` |
| `width` | number | `80` |
| `height` | number | `20` |
| `label` | string | `'values'` |

Renders as: `role="img"` SVG bar strip — bars `color.chart.blue.bold`, **last bar
`intentColor(intent)`** (current emphasis), baseline `color.border`. Dashed gridlines only when
`height ≥ 60`. aria `"{label}: {n} bars, up|down|flat"`. Empty `data` → empty SVG.

### `PaceStatus`
| prop | type | default |
|---|---|---|
| `status` | `'on-track'\|'behind'\|'at-risk'` | — |
| `label` | node? | — |

Renders as: a small filled dot `●` (intent colour) + a `Lozenge`. Status maps —
`on-track→success "On Track"`, `behind→warning "Behind"`, `at-risk→danger "At Risk"`; unknown →
neutral with text = the raw `status`. `label` overrides the default text.

---

## States (also exported individually)

### `Skeleton`
`{ height?: number = 16 }`. Renders as: pulsing bar — `role="status"` aria "Loading", radius 6,
`color.border` @0.4, `cc-pulse` 1.2s animation.

### `EmptyState`
`{ message: node }`. Renders as: `role="status"` div, 13px `color.text.subtle`, padding 12×0.

### `ErrorState`
`{ message: string, onRetry?: function }`. Renders as: `role="alert"` `color.text.danger`
message; if `onRetry`, a bordered "Retry" button follows.
