import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import { token } from '@atlaskit/tokens';
import { GADGET_CATALOG, REPORT_PRESETS } from '../gadgetCatalog';
import { GadgetPreviewCard } from '../GadgetPreviewCard';

// All 13 GadgetEdit components — keyed by gvl-prefixed manifest key.
import { DeliveryGadgetEdit } from '../../gadgets/delivery/DeliveryGadgetEdit';
import { ThroughputGadgetEdit } from '../../gadgets/throughput/ThroughputGadgetEdit';
import { QualityGadgetEdit } from '../../gadgets/quality/QualityGadgetEdit';
import { HoursGadgetEdit } from '../../gadgets/hours/HoursGadgetEdit';
import { FlowGadgetEdit } from '../../gadgets/flow/FlowGadgetEdit';
import { CcbGadgetEdit } from '../../gadgets/ccb/CcbGadgetEdit';
import { SleGadgetEdit } from '../../gadgets/sle/SleGadgetEdit';
import { AbandonedGadgetEdit } from '../../gadgets/abandoned/AbandonedGadgetEdit';
import { MetricTileEdit } from '../../gadgets/metric-tile/MetricTileEdit';
import { ChartGadgetEdit } from '../../gadgets/chart/ChartGadgetEdit';
import { IssueListEdit } from '../../gadgets/issue-list/IssueListEdit';
import { ControllerEdit } from '../../gadgets/controller/ControllerEdit';
import { ReportBuilder } from '../../gadgets/report/ReportBuilder';

// Map gadget key → Edit component. Every key in KNOWN_GADGET_KEYS must appear here.
const GADGET_EDIT_MAP = {
  'gvl-delivery':   DeliveryGadgetEdit,
  'gvl-throughput': ThroughputGadgetEdit,
  'gvl-quality':    QualityGadgetEdit,
  'gvl-hours':      HoursGadgetEdit,
  'gvl-flow':       FlowGadgetEdit,
  'gvl-ccb':        CcbGadgetEdit,
  'gvl-sle':        SleGadgetEdit,
  'gvl-abandoned':  AbandonedGadgetEdit,
  'gvl-metric-tile': MetricTileEdit,
  'gvl-chart':      ChartGadgetEdit,
  'gvl-issue-list': IssueListEdit,
  'gvl-controller': ControllerEdit,
  'gvl-report':     ReportBuilder,
};

// ── ADS form tokens ──────────────────────────────────────────────────────────

const fieldLabel = {
  display: 'block', fontSize: 12, fontWeight: 600,
  color: token('color.text.subtle'), marginBottom: 4,
};
const inputStyle = {
  width: '100%', boxSizing: 'border-box', fontSize: 14, color: token('color.text'),
  background: token('elevation.surface'), border: `1px solid ${token('color.border.input', '#8590A2')}`,
  borderRadius: 3, padding: '8px 10px',
};
const sectionTitle = {
  fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase',
  color: token('color.text.subtlest'), margin: '0 0 10px',
};
const iconBtn = {
  fontSize: 13, fontWeight: 600, border: `1px solid ${token('color.border')}`,
  borderRadius: 3, padding: '2px 8px', cursor: 'pointer', background: token('elevation.surface'),
  color: token('color.text.subtle'),
};
const removeBtn = {
  fontSize: 12, fontWeight: 500, border: `1px solid ${token('color.border.danger')}`,
  borderRadius: 3, padding: '2px 8px', cursor: 'pointer', background: token('elevation.surface'),
  color: token('color.text.danger'),
};
const primaryBtn = (disabled) => ({
  fontSize: 14, fontWeight: 600, border: 0, borderRadius: 3, padding: '8px 14px',
  cursor: disabled ? 'not-allowed' : 'pointer',
  background: disabled ? token('color.background.disabled', '#091E4208') : token('color.background.brand.bold'),
  color: disabled ? token('color.text.disabled', '#A5ADBA') : token('color.text.inverse'),
});
const dangerBtn = {
  fontSize: 14, fontWeight: 500, border: `1px solid ${token('color.border.danger')}`,
  borderRadius: 3, padding: '7px 14px', cursor: 'pointer', background: token('elevation.surface'),
  color: token('color.text.danger'),
};
const cancelBtn = {
  fontSize: 14, fontWeight: 500, border: `1px solid ${token('color.border')}`,
  borderRadius: 3, padding: '7px 14px', cursor: 'pointer', background: token('elevation.surface'),
  color: token('color.text.subtle'),
};

// Generates a short collision-resistant client-side id for a new dashboard.
// Uses Date.now() + random suffix — adequate for org-level custom dashboards
// (low cardinality, no concurrent creation expected). The id is an opaque string
// that the backend stores as-is; it never needs to be globally unique across orgs.
function newDashboardId() {
  return `d-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

// Generates a stable client-side uid for a gadget row in component state.
// Lives in React state ONLY — never persisted to storage (stripped in handleSave).
// Stable uid-keying prevents React from reusing a stale child instance (mount-only
// useState in *GadgetEdit) across reorder/delete when two gadgets share the same key.
function newGadgetUid() {
  return `g-${Math.random().toString(36).slice(2, 9)}`;
}

// GadgetRow — one added gadget in the composer list (its Edit panel + reorder + col-span + remove).
function GadgetRow({ gadget, index, total, catalog, onConfigUpdate, onMoveUp, onMoveDown, onRemove, onColSpan }) {
  const EditComp = GADGET_EDIT_MAP[gadget.key];
  const descriptor = catalog.find((c) => c.key === gadget.key);
  const title = descriptor ? descriptor.title : gadget.key;

  return (
    <div style={{
      background: token('elevation.surface'),
      border: `1px solid ${token('color.border')}`,
      borderRadius: 6,
      marginBottom: 12,
      overflow: 'hidden',
    }}>
      {/* Gadget row header: title + reorder + col-span + remove */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
        padding: '8px 12px',
        background: token('elevation.surface.sunken'),
        borderBottom: `1px solid ${token('color.border')}`,
      }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: token('color.text'), flexGrow: 1 }}>
          {title}
        </span>

        {/* Reorder */}
        <button
          type="button"
          onClick={onMoveUp}
          disabled={index === 0}
          style={iconBtn}
          aria-label="Move up"
          title="Move up"
        >↑</button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={index >= total - 1}
          style={iconBtn}
          aria-label="Move down"
          title="Move down"
        >↓</button>

        {/* Col-span */}
        <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: token('color.text.subtle') }}>
          Col span:
          <select
            value={gadget.colSpan || 1}
            onChange={(e) => onColSpan(Number(e.target.value))}
            style={{ fontSize: 12, borderRadius: 3, border: `1px solid ${token('color.border.input', '#8590A2')}`, padding: '2px 4px' }}
          >
            <option value={1}>1</option>
            <option value={2}>2</option>
          </select>
        </label>

        {/* Remove */}
        <button type="button" onClick={onRemove} style={removeBtn} aria-label="Remove gadget">
          Remove
        </button>
      </div>

      {/* Edit panel */}
      <div style={{ padding: 14 }}>
        {EditComp
          ? <EditComp config={gadget.config} onSubmit={onConfigUpdate} />
          : <div style={{ fontSize: 13, color: token('color.text.subtle') }}>No edit panel for this gadget.</div>
        }
      </div>
    </div>
  );
}

// DashboardComposer — full create/edit UI for a single custom dashboard.
//
// Props:
//   dashboards  — the full current list (required for merge-on-save).
//   editTarget  — null → new dashboard; object → existing dashboard being edited.
//   onClose     — called when the composer should be dismissed (cancel OR post-save success).
//
// Save: merges this dashboard into the full list → calls saveCustomDashboards({ dashboards }).
// Delete: removes this dashboard → calls saveCustomDashboards({ dashboards: filtered list }).
// Error: ok:false from the resolver shows an honest error banner, never a false "Saved" (T-021).
export function DashboardComposer({ dashboards, editTarget, onClose }) {
  const [name, setName]       = useState(editTarget ? editTarget.name : '');
  // Each gadget in state: { uid, key, config, colSpan }. uid is client-side only — stripped
  // before persisting (handleSave). Stable uid-keying prevents React from reusing stale child
  // instances (mount-only useState in *GadgetEdit) when two same-key gadgets are reordered/deleted.
  const [gadgets, setGadgets] = useState(
    editTarget
      ? (editTarget.gadgets || []).map((g) => ({ colSpan: 1, ...g, uid: newGadgetUid() }))
      : [],
  );
  const [saving, setSaving]   = useState(false);
  const [error, setError]     = useState(null);

  // Archived (bespoke flagship) gadgets stay selectable but sort last in the picker — a stable
  // sort keyed on the archived flag (non-archived: 0, archived: 1) preserves catalog order
  // within each group.
  const catalog = [...GADGET_CATALOG].sort((a, b) => (a.archived === true ? 1 : 0) - (b.archived === true ? 1 : 0));

  // Add a gadget from the catalog with its default config.
  // Assigns a fresh uid so GadgetRow is keyed stably regardless of position.
  const handleAdd = (descriptor) => {
    setGadgets((prev) => [
      ...prev,
      { uid: newGadgetUid(), key: descriptor.key, config: { ...(descriptor.config || {}) }, colSpan: 1 },
    ]);
  };

  // Receive a config update from a gadget's Edit panel (via onSubmit).
  const handleConfigUpdate = (index, cfg) => {
    setGadgets((prev) => prev.map((g, i) => (i === index ? { ...g, config: cfg } : g)));
  };

  const handleRemove = (index) => {
    setGadgets((prev) => prev.filter((_, i) => i !== index));
  };

  const handleMoveUp = (index) => {
    if (index === 0) return;
    setGadgets((prev) => {
      const next = [...prev];
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      return next;
    });
  };

  const handleMoveDown = (index) => {
    setGadgets((prev) => {
      if (index >= prev.length - 1) return prev;
      const next = [...prev];
      [next[index], next[index + 1]] = [next[index + 1], next[index]];
      return next;
    });
  };

  const handleColSpan = (index, value) => {
    setGadgets((prev) => prev.map((g, i) => (i === index ? { ...g, colSpan: value } : g)));
  };

  // Save: merge this dashboard into the full list, persist via the existing adminOnly resolver.
  const handleSave = async () => {
    if (!name.trim()) { setError('Dashboard name is required.'); return; }
    setSaving(true);
    setError(null);

    const id = editTarget ? editTarget.id : newDashboardId();
    // Strip client-only uid before persisting — backend shape is {key,config,colSpan} only.
    // eslint-disable-next-line no-unused-vars
    const persistedGadgets = gadgets.map(({ uid: _uid, ...rest }) => rest);
    const thisDashboard = { id, name: name.trim(), gadgets: persistedGadgets };

    // Merge: replace if editing, append if new. Send the FULL list — saveCustomDashboards replaces blob.
    const updatedList = editTarget
      ? dashboards.map((d) => (d.id === editTarget.id ? thisDashboard : d))
      : [...dashboards, thisDashboard];

    let result;
    try {
      result = await invoke('saveCustomDashboards', { dashboards: updatedList });
    } catch (e) {
      setSaving(false);
      setError(e.message || 'Unexpected error — please try again.');
      return;
    }

    setSaving(false);
    if (result && result.ok) {
      onClose();
    } else {
      setError((result && result.error) || 'Save failed — you may need admin access.');
    }
  };

  // Delete: remove this dashboard, persist.
  const handleDelete = async () => {
    if (!editTarget) return;
    setSaving(true);
    setError(null);

    const updatedList = dashboards.filter((d) => d.id !== editTarget.id);

    let result;
    try {
      result = await invoke('saveCustomDashboards', { dashboards: updatedList });
    } catch (e) {
      setSaving(false);
      setError(e.message || 'Unexpected error — please try again.');
      return;
    }

    setSaving(false);
    if (result && result.ok) {
      onClose();
    } else {
      setError((result && result.error) || 'Delete failed — you may need admin access.');
    }
  };

  const nameOk = !!name.trim();

  return (
    <section aria-label={editTarget ? `Edit ${editTarget.name}` : 'New dashboard'}>
      <div style={{ display: 'grid', gap: 20 }}>

        {/* Heading */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: token('color.text') }}>
            {editTarget ? `Edit: ${editTarget.name}` : 'New dashboard'}
          </h2>
        </div>

        {/* Name field */}
        <div>
          <label style={fieldLabel} htmlFor="composer-name">Dashboard name</label>
          <input
            id="composer-name"
            style={{ ...inputStyle, maxWidth: 400 }}
            value={name}
            onChange={(e) => { setName(e.target.value); setError(null); }}
            placeholder="e.g. Sprint Overview"
            autoComplete="off"
          />
        </div>

        {/* Gadget picker */}
        <div>
          <p style={sectionTitle}>Add gadgets</p>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
            gap: 12,
          }}>
            {catalog.map((g) => (
              <GadgetPreviewCard
                key={g.key}
                gadget={g}
                onAdd={() => handleAdd(g)}
                maxHeight={120}
              />
            ))}
          </div>
        </div>

        {/* Report presets picker — T-043 Slice 1.
            Each preset is a named, pre-filled gvl-report config (Decision F-6: literal JQL).
            Adding a preset calls the existing handleAdd() with a synthetic descriptor whose
            key='gvl-report' and config=preset.reportDef — reusing the add path unchanged.
            React key uses preset.key (unique preset id), not the shared gadget key 'gvl-report'. */}
        {REPORT_PRESETS && REPORT_PRESETS.length > 0 && (
          <div>
            <p style={sectionTitle}>Report presets</p>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
              gap: 12,
            }}>
              {REPORT_PRESETS.map((preset) => (
                <GadgetPreviewCard
                  key={preset.key}
                  gadget={{ key: 'gvl-report', title: preset.title, config: preset.reportDef }}
                  onAdd={() => handleAdd({ key: 'gvl-report', title: preset.title, config: preset.reportDef })}
                  maxHeight={120}
                />
              ))}
            </div>
          </div>
        )}

        {/* Added-gadgets list */}
        {gadgets.length > 0 && (
          <div>
            <p style={sectionTitle}>Dashboard gadgets ({gadgets.length})</p>
            {gadgets.map((g, i) => (
              <GadgetRow
                key={g.uid}
                gadget={g}
                index={i}
                total={gadgets.length}
                catalog={catalog}
                onConfigUpdate={(cfg) => handleConfigUpdate(i, cfg)}
                onMoveUp={() => handleMoveUp(i)}
                onMoveDown={() => handleMoveDown(i)}
                onRemove={() => handleRemove(i)}
                onColSpan={(v) => handleColSpan(i, v)}
              />
            ))}
          </div>
        )}

        {/* Honest error banner (T-021: never shows "Saved" on failure) */}
        {error && (
          <div
            role="alert"
            style={{
              padding: '10px 14px', borderRadius: 4,
              background: token('color.background.danger'),
              border: `1px solid ${token('color.border.danger')}`,
              color: token('color.text.danger'),
              fontSize: 14,
            }}
          >
            {error}
          </div>
        )}

        {/* Action bar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {editTarget && (
            <button type="button" onClick={handleDelete} disabled={saving} style={dangerBtn} aria-label="Delete dashboard">
              Delete dashboard
            </button>
          )}
          <span style={{ flexGrow: 1 }} />
          <button type="button" onClick={onClose} disabled={saving} style={cancelBtn}>
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !nameOk}
            style={primaryBtn(saving || !nameOk)}
            aria-label="Save"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </section>
  );
}
