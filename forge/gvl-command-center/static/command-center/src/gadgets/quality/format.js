// Pure transforms for the Quality & SOC2 flagship gadget — no @forge/* imports.

const BAND_INTENT = { good: 'success', amber: 'warning', bad: 'danger' };
export function bandIntent(band) {
  return BAND_INTENT[band] || 'neutral';
}

// Defect-ratio-by-module → bar data (% defects), dropping modules with no issues.
// Modules with null total or null pct (failed count read) are excluded rather than
// fabricating a 0 bar. Real pct=0 with total>0 is kept (no defects in that module).
export function defectBars(defectByModule) {
  return (defectByModule || [])
    .filter((m) => m.total != null && m.total > 0 && m.pct != null)
    .map((m) => ({ module: m.module, pct: m.pct }));
}

// Approval breakdown → Yes / No / Human-Validated StatGrid tiles.
// null values (failed count read) render "—"; undefined (missing whole object) renders "0".
export function approvalTiles(approval) {
  const a = approval || {};
  return [
    { value: a.yes === null ? '—' : String(a.yes ?? 0), label: 'Approved' },
    { value: a.no === null ? '—' : String(a.no ?? 0), label: 'Rejected' },
    { value: a.humanValidated === null ? '—' : String(a.humanValidated ?? 0), label: 'Human-validated' },
  ];
}
