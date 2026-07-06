import React from 'react';
import { token } from '@atlaskit/tokens';
import { surface } from './tokens';
import { formatValue } from './format';

// Bold intent hues — echo the ProgressRing conic treatment so the gauge reads in the same
// vocabulary. Zones + the value arc use the bold colour (matching the mockup threshold band);
// the value-marker and target tick stay high-contrast `color.text`. Colour via token() only.
const BOLD = {
  success: token('color.chart.success.bold'),
  warning: token('color.chart.orange.bold'),
  danger: token('color.chart.danger.bold'),
  link: token('color.chart.blue.bold'),
  neutral: token('color.text.subtle'),
};

function boldColor(intent) {
  return BOLD[intent] || BOLD.neutral;
}

// ── SVG arc helpers ──────────────────────────────────────────────────────────
// Angles in standard-math degrees (CCW from positive-x).
// SVG y-axis is inverted, so we negate sin to get visually correct UP direction.

function svgPoint(cx, cy, r, angleDeg) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy - r * Math.sin(rad),
  };
}

/**
 * Build an SVG arc path.
 * Angles in standard-math degrees (CCW = positive direction).
 * Going from startAngle → endAngle in the *decreasing* (clockwise visual) direction
 * corresponds to SVG sweep=1 (because y is flipped).
 *
 * @param {number} cx,cy  centre
 * @param {number} r      radius
 * @param {number} startDeg  start angle (standard math)
 * @param {number} endDeg    end angle (standard math), reached going *clockwise visually*
 */
function arcPath(cx, cy, r, startDeg, endDeg) {
  const s = svgPoint(cx, cy, r, startDeg);
  const e = svgPoint(cx, cy, r, endDeg);
  // Angular span going CW visually = decreasing standard-math angle
  const span = ((startDeg - endDeg) % 360 + 360) % 360;
  const largeArc = span > 180 ? 1 : 0;
  // sweep=1 → CW in SVG (visually CW because y is flipped)
  return `M ${s.x} ${s.y} A ${r} ${r} 0 ${largeArc} 1 ${e.x} ${e.y}`;
}

// ── Gauge variants ───────────────────────────────────────────────────────────

const HALF_START = 180; // left
const HALF_END = 0;     // right  (span 180° CW visually = through TOP)

const RAD_START = 225;  // bottom-left
const RAD_END = -45;    // bottom-right (span 270° CW visually)

function clampPct(value, min, max) {
  if (max === min) return 0;
  return Math.min(1, Math.max(0, (value - min) / (max - min)));
}

/** Draw track + value arc for halfDonut or radial, without zones */
function SimpleArc({ cx, cy, r, pct, strokeW, trackColor, fillColor, startDeg, endDeg }) {
  const trackPath = arcPath(cx, cy, r, startDeg, endDeg);

  // value end angle: interpolate from start toward end (CW visually = decreasing angle)
  const span = ((startDeg - endDeg) % 360 + 360) % 360;
  const valueAngle = startDeg - pct * span;
  const valuePath = pct > 0 ? arcPath(cx, cy, r, startDeg, valueAngle) : null;

  return (
    <>
      <path d={trackPath} fill="none" stroke={trackColor} strokeWidth={strokeW} />
      {valuePath && (
        <path d={valuePath} fill="none" stroke={fillColor} strokeWidth={strokeW} strokeLinecap="round" />
      )}
    </>
  );
}

/** Draw track as coloured zone segments */
function ZoneArcs({ cx, cy, r, min, max, zones, strokeW, startDeg, endDeg }) {
  const span = ((startDeg - endDeg) % 360 + 360) % 360;
  let prevPct = 0;
  return zones.map((zone, i) => {
    const pct = clampPct(zone.upTo, min, max);
    const segStart = startDeg - prevPct * span;
    const segEnd = startDeg - pct * span;
    const color = boldColor(zone.intent);
    const d = arcPath(cx, cy, r, segStart, segEnd);
    prevPct = pct;
    return (
      <path key={i} d={d} fill="none" stroke={color} strokeWidth={strokeW} />
    );
  });
}

// ── Main component ───────────────────────────────────────────────────────────

export function GaugeTile({
  value,
  min = 0,
  max = 100,
  target,
  zones,
  variant = 'halfDonut',
  label,
  intent,
}) {
  const ariaLabel = `${label}: ${formatValue(value)} of ${formatValue(max)}`;

  // Honest data (§0.3): a null/non-finite value never draws a filled arc, a coloured zone
  // band, a needle or a value-marker — it renders a neutral track + a "No data" centre.
  const hasValue = Number.isFinite(value);
  const pct = hasValue ? clampPct(value, min, max) : 0;

  const isRadial = variant === 'radial';
  const isNeedle = variant === 'needle';

  // Layout — halfDonut/needle: 160×100; radial: 140×140
  const W = isRadial ? 140 : 160;
  const H = isRadial ? 140 : 100;
  const cx = W / 2;
  const cy = isRadial ? H / 2 : H - 10;
  const r = isRadial ? 52 : 60;
  const strokeW = 10;

  const startDeg = isRadial ? RAD_START : HALF_START;
  const endDeg = isRadial ? RAD_END : HALF_END;
  const span = ((startDeg - endDeg) % 360 + 360) % 360;

  const trackColor = surface.border;
  const fillColor = boldColor(intent || 'link');

  const showZones = Boolean(zones) && hasValue;

  // Target tick position
  const targetPct = target != null ? clampPct(target, min, max) : null;
  const targetAngle = targetPct != null ? startDeg - targetPct * span : null;
  const targetInner = targetAngle != null ? svgPoint(cx, cy, r - strokeW / 2 - 2, targetAngle) : null;
  const targetOuter = targetAngle != null ? svgPoint(cx, cy, r + strokeW / 2 + 2, targetAngle) : null;

  // Value marker — shown on zone variants (halfDonut + radial) where the arc colour encodes
  // zones rather than progress, so there is no filled arc to indicate where value sits.
  // Skipped for needle (the needle line already shows the position) and when there is no value.
  const valueAngle = startDeg - pct * span;
  const showValueMarker = showZones && !isNeedle;
  const valueMarkerInner = showValueMarker ? svgPoint(cx, cy, r - strokeW / 2 - 2, valueAngle) : null;
  const valueMarkerOuter = showValueMarker ? svgPoint(cx, cy, r + strokeW / 2 + 2, valueAngle) : null;

  // Needle tip
  const needleTip = isNeedle && hasValue ? svgPoint(cx, cy, r - 4, valueAngle) : null;

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center' }}
    >
      <svg width={W} height={H} aria-hidden="true">
        {showZones ? (
          <ZoneArcs
            cx={cx} cy={cy} r={r} min={min} max={max}
            zones={zones} strokeW={strokeW}
            startDeg={startDeg} endDeg={endDeg}
          />
        ) : (
          <SimpleArc
            cx={cx} cy={cy} r={r} pct={pct} strokeW={strokeW}
            trackColor={trackColor} fillColor={fillColor}
            startDeg={startDeg} endDeg={endDeg}
          />
        )}

        {/* Needle pointer */}
        {isNeedle && needleTip && (
          <line
            x1={cx} y1={cy}
            x2={needleTip.x} y2={needleTip.y}
            stroke={fillColor} strokeWidth={2} strokeLinecap="round"
          />
        )}

        {/* Target tick */}
        {targetInner && targetOuter && (
          <line
            data-testid="gt-target"
            x1={targetInner.x} y1={targetInner.y}
            x2={targetOuter.x} y2={targetOuter.y}
            stroke={surface.text} strokeWidth={2}
          />
        )}

        {/* Value marker — high-contrast tick showing current value position on zone arcs */}
        {showValueMarker && valueMarkerInner && valueMarkerOuter && (
          <line
            data-testid="gt-value-marker"
            x1={valueMarkerInner.x} y1={valueMarkerInner.y}
            x2={valueMarkerOuter.x} y2={valueMarkerOuter.y}
            stroke={surface.text} strokeWidth={2}
          />
        )}
      </svg>

      {/* Centre label — positioned absolutely-ish via text below */}
      <div style={{ textAlign: 'center', marginTop: -20 }}>
        <div
          style={{
            fontSize: 20,
            fontWeight: 800,
            color: hasValue ? fillColor : surface.subtext,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {hasValue ? formatValue(value) : 'No data'}
        </div>
        {label && (
          <div style={{ fontSize: 11, color: surface.subtext }}>{label}</div>
        )}
      </div>
    </div>
  );
}
