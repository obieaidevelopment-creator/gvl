import React, { useEffect, useRef, useState } from 'react';
import { token } from '@atlaskit/tokens';
import { Skeleton } from '../design-system';

const PREVIEW_MAX_HEIGHT = 260;

// A titled, height-capped card that renders a live gadget preview. The gadget's real,
// self-fetching GadgetView is LAZY-mounted: it only mounts once the card scrolls into view
// (IntersectionObserver) so a gallery of ~12 previews doesn't fire 12 resolver fan-outs on
// first paint. When IntersectionObserver is unavailable (jsdom tests / older runtimes) the
// View mounts immediately. Built to double as SP-3's gadget-picker card.
//
// gadget descriptor: { key, title, View, config } — `View` is the actual GadgetView component,
// `config` its representative gadget configuration, `title` the manifest gadget title.
// onAdd (optional) — when provided, the card footer becomes an interactive "Add to dashboard"
// button that fires this callback. When absent, the footer reverts to the original informational
// "Add gadget → {title}" note (the live Jira dashboard path — byte-identical to today).
export function GadgetPreviewCard({ gadget, maxHeight = PREVIEW_MAX_HEIGHT, onAdd }) {
  const { title, View, config } = gadget;
  const ref = useRef(null);
  const hasIO = typeof IntersectionObserver !== 'undefined';
  const [visible, setVisible] = useState(!hasIO);

  useEffect(() => {
    if (visible || !hasIO) return undefined;
    const el = ref.current;
    if (!el) { setVisible(true); return undefined; }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visible, hasIO]);

  return (
    <div
      ref={ref}
      style={{
        background: token('elevation.surface'),
        border: `1px solid ${token('color.border')}`,
        borderRadius: 8,
        boxShadow: token('elevation.shadow.raised'),
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Title bar — mirrors the mockup gadget-tile header. */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '10px 14px',
          borderBottom: `1px solid ${token('color.border')}`,
        }}
      >
        <span style={{ fontSize: 14, fontWeight: 600, color: token('color.text') }}>{title}</span>
      </div>

      {/* Live preview, height-capped (overflow clipped so a tall gadget can't blow out the grid).
          NON-INTERACTIVE: the mounted GadgetView is fully wired (e.g. the Controller's Apply/Clear
          would mutate the org-wide dashboard filter, drill-links would navigate), so the preview
          region swallows all pointer input and is hidden from AT. It's a preview, not a live gadget
          — the card title + add-note stay interactive. This is also SP-3's picker base: select the
          card, don't operate the gadget. */}
      <div
        data-testid="gadget-preview"
        aria-hidden="true"
        style={{ maxHeight, overflow: 'hidden', padding: 14, pointerEvents: 'none' }}
      >
        {visible ? <View config={config} /> : <Skeleton height={96} />}
      </div>

      {/* Footer: "Add" button when onAdd is provided (SP-3 composer picker); informational note otherwise. */}
      {onAdd ? (
        <div style={{ padding: '8px 14px', borderTop: `1px solid ${token('color.border')}`, background: token('elevation.surface.sunken') }}>
          <button
            type="button"
            onClick={onAdd}
            style={{
              fontSize: 13, fontWeight: 600, border: `1px solid ${token('color.border.selected')}`,
              borderRadius: 3, padding: '4px 12px', cursor: 'pointer',
              background: token('color.background.selected'), color: token('color.text.selected'),
              width: '100%',
            }}
          >
            + Add {title}
          </button>
        </div>
      ) : (
        <div
          style={{
            padding: '9px 14px',
            borderTop: `1px solid ${token('color.border')}`,
            fontSize: 12,
            color: token('color.text.subtle'),
            background: token('elevation.surface.sunken'),
            lineHeight: 1.5,
          }}
        >
          Add to a Jira dashboard:{' '}
          <strong style={{ color: token('color.text') }}>Add gadget → {title}</strong>
        </div>
      )}
    </div>
  );
}
