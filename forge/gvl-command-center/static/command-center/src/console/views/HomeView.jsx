import React from 'react';
import { token } from '@atlaskit/tokens';
import { invoke, router } from '@forge/bridge';
import { ChartCard, KpiStat, StatGrid, DataList, Lozenge, ProgressRing } from '../../design-system';
import { useMetric } from '../../gadgets/shared/useMetric';
import { useResolver } from '../../gadgets/shared/useResolver';

const DASH = '—';

// Backend band() emits 'good' | 'amber' | 'bad' | null (registry.js).
function bandIntent(band) {
  if (band === 'good') return 'success';
  if (band === 'amber') return 'warning';
  if (band === 'bad') return 'danger';
  return 'neutral';
}

// Honest formatter: a null/absent metric value renders "—", never a fabricated number.
function fmtMetric(m) {
  if (!m || m.value == null) return DASH;
  if (m.unit === 'percent') return `${m.value}%`;
  if (m.unit === 'days') return `${m.value}d`;
  return `${m.value}`;
}
function fmtTarget(m) {
  if (!m || m.target == null) return undefined;
  if (m.unit === 'percent') return `Target ${m.target}%`;
  if (m.unit === 'days') return `Target ${m.target}d`;
  return `Target ${m.target}`;
}

// Abandoned-work signal → severity.
const SEV = { S1: 'danger', S2: 'danger', S5: 'danger', S3: 'warning', S4: 'warning', S6: 'neutral' };
const SEV_RANK = { danger: 3, warning: 2, neutral: 1 };
const SEV_LABEL = { danger: 'High', warning: 'Medium', neutral: 'Low' };
function itemSeverity(scenarios) {
  let best = 'neutral';
  for (const s of scenarios || []) {
    const sv = SEV[s] || 'neutral';
    if (SEV_RANK[sv] > SEV_RANK[best]) best = sv;
  }
  return best;
}
function stripeColor(sev) {
  if (sev === 'danger') return token('color.chart.danger.bold');
  if (sev === 'warning') return token('color.chart.orange.bold');
  return token('color.text.subtlest');
}

function SectionLabel({ children }) {
  return (
    <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: token('color.text.subtlest'), margin: '0 0 12px' }}>
      {children}
    </div>
  );
}

// HomeView — the delivery & governance overview. KPI row + Delivery-health and Throughput
// panels + a "Needs attention" strip, all wired to the existing registry metrics and
// composite resolvers. Missing/failed data renders "—" or a no-data state (never a fake 0).
export function HomeView() {
  const onTime = useMetric('on-time-pct');
  const lead = useMetric('lead-time-median');
  const soc2 = useMetric('soc2-coverage');
  const ccb = useMetric('ccb-open');
  const delivery = useResolver('getDeliveryGadget');
  const throughput = useResolver('getThroughputGadget');
  const abandoned = useResolver('getAbandonedWork');

  const byYear = throughput.data && Array.isArray(throughput.data.byYear) ? throughput.data.byYear : [];
  const latestYear = byYear.length ? byYear[byYear.length - 1] : null;
  const maxResolved = byYear.reduce((mx, r) => Math.max(mx, r.resolved || 0), 0) || 1;

  const dd = delivery.data;
  const ringPct = onTime.data && onTime.data.value != null ? onTime.data.value : dd && dd.onTimePct != null ? dd.onTimePct : null;

  const items = (abandoned.data && Array.isArray(abandoned.data.items) ? abandoned.data.items : []).slice(0, 5);

  return (
    <section aria-label="Overview" style={{ display: 'grid', gap: 20 }}>
      <div>
        <SectionLabel>Delivery &amp; governance overview</SectionLabel>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12 }}>
          <KpiStat label="On-time delivery" value={fmtMetric(onTime.data)} sub={fmtTarget(onTime.data)} intent={bandIntent(onTime.data && onTime.data.band)} />
          <KpiStat label="Lead time · median" value={fmtMetric(lead.data)} sub={fmtTarget(lead.data)} intent={bandIntent(lead.data && lead.data.band)} />
          <KpiStat label="Throughput" value={latestYear ? `${latestYear.resolved}` : DASH} sub={latestYear ? `Resolved in ${latestYear.year}` : undefined} />
          <KpiStat label="SOC2 gate coverage" value={fmtMetric(soc2.data)} sub={fmtTarget(soc2.data)} intent={bandIntent(soc2.data && soc2.data.band)} />
          <KpiStat label="Open CCB changes" value={fmtMetric(ccb.data)} intent={bandIntent(ccb.data && ccb.data.band)} />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <ChartCard
          title="Delivery health"
          caption="On-time % · Projects & Epics"
          state={delivery.loading ? 'loading' : 'ready'}
          error={delivery.error}
          isEmpty={!delivery.loading && !delivery.error && !dd}
          emptyMessage="No delivery data"
          actions={onTime.data && (onTime.data.band === 'amber' || onTime.data.band === 'bad') ? <Lozenge intent={bandIntent(onTime.data.band)}>Below target</Lozenge> : undefined}
        >
          <div style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
            {ringPct != null ? (
              <ProgressRing pct={ringPct} label="On time" intent={bandIntent(onTime.data && onTime.data.band)} />
            ) : (
              <div style={{ width: 112, textAlign: 'center', color: token('color.text.subtlest'), fontSize: 13 }}>{DASH}</div>
            )}
            <div style={{ flex: 1 }}>
              <StatGrid
                columns={3}
                items={dd ? [
                  { value: dd.slipN != null ? `${dd.slipN}` : DASH, label: 'Delivered' },
                  { value: dd.onTime != null ? `${dd.onTime}` : DASH, label: 'On time' },
                  { value: dd.slipMedian != null ? `${dd.slipMedian}d` : DASH, label: 'Avg slip' },
                ] : []}
              />
            </div>
          </div>
        </ChartCard>

        <ChartCard
          title="Throughput"
          caption="Issues resolved · by year"
          state={throughput.loading ? 'loading' : 'ready'}
          error={throughput.error}
          isEmpty={!throughput.loading && !throughput.error && byYear.length === 0}
          emptyMessage="No throughput data"
        >
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 132, borderBottom: `1px solid ${token('color.border')}`, paddingTop: 6 }}>
            {byYear.map((r, i) => {
              const isLast = i === byYear.length - 1;
              const h = Math.max(4, Math.round(((r.resolved || 0) / maxResolved) * 100));
              return (
                <div key={r.year} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: token('color.text.subtle'), marginBottom: 4, fontVariantNumeric: 'tabular-nums' }}>{r.resolved}</div>
                  <div style={{ width: '100%', height: `${h}%`, borderRadius: '3px 3px 0 0', background: isLast ? token('color.chart.blue.bold') : token('color.chart.blue.bolder', '#B3D0F7') }} />
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
            {byYear.map((r) => (
              <span key={r.year} style={{ flex: 1, textAlign: 'center', fontSize: 10, color: token('color.text.subtlest') }}>{r.year}</span>
            ))}
          </div>
        </ChartCard>
      </div>

      <ChartCard
        title="Needs attention"
        caption="Abandoned-work signals"
        state={abandoned.loading ? 'loading' : 'ready'}
        error={abandoned.error}
        isEmpty={!abandoned.loading && !abandoned.error && items.length === 0}
        emptyMessage="No abandoned work detected."
        actions={<button type="button" onClick={() => router.open('/jira/apps')} style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', font: 'inherit', fontWeight: 600, color: token('color.link') }}>View in Abandoned work →</button>}
      >
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {items.map((it, idx) => {
            const sev = itemSeverity(it.scenarios);
            const isLast = idx === items.length - 1;
            return (
              <li key={it.key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 0', borderBottom: isLast ? 'none' : `1px solid ${token('color.border')}` }}>
                <span aria-hidden="true" style={{ width: 4, alignSelf: 'stretch', borderRadius: 3, background: stripeColor(sev) }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, color: token('color.text') }}>
                    <span style={{ fontWeight: 600, color: token('color.link') }}>{it.key}</span>{' '}{it.summary}
                  </div>
                  <div style={{ fontSize: 11, color: token('color.text.subtlest'), marginTop: 1 }}>
                    {[it.module, it.issuetype, it.status].filter(Boolean).join(' · ')} · idle {it.updatedAge}d
                  </div>
                </div>
                <Lozenge intent={sev}>{SEV_LABEL[sev]}</Lozenge>
              </li>
            );
          })}
        </ul>
      </ChartCard>
    </section>
  );
}
