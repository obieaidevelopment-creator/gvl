import React from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import { token } from '@atlaskit/tokens';
import { initTheme } from '../design-system';
import '../base.css';
import '../theme-attrs.js';
import { MetricTileView } from './metric-tile/MetricTileView';
import { MetricTileEdit } from './metric-tile/MetricTileEdit';
import { ChartGadgetView } from './chart/ChartGadgetView';
import { ChartGadgetEdit } from './chart/ChartGadgetEdit';
import { IssueListView }   from './issue-list/IssueListView';
import { IssueListEdit }   from './issue-list/IssueListEdit';
import { ControllerView } from './controller/ControllerView';
import { ControllerEdit } from './controller/ControllerEdit';
import { DeliveryGadgetView } from './delivery/DeliveryGadgetView';
import { DeliveryGadgetEdit } from './delivery/DeliveryGadgetEdit';
import { FlowGadgetView } from './flow/FlowGadgetView';
import { FlowGadgetEdit } from './flow/FlowGadgetEdit';
import { HoursGadgetView } from './hours/HoursGadgetView';
import { HoursGadgetEdit } from './hours/HoursGadgetEdit';
import { ThroughputGadgetView } from './throughput/ThroughputGadgetView';
import { ThroughputGadgetEdit } from './throughput/ThroughputGadgetEdit';
import { QualityGadgetView } from './quality/QualityGadgetView';
import { QualityGadgetEdit } from './quality/QualityGadgetEdit';
import { CcbGadgetView } from './ccb/CcbGadgetView';
import { CcbGadgetEdit } from './ccb/CcbGadgetEdit';
import { SleGadgetView } from './sle/SleGadgetView';
import { SleGadgetEdit } from './sle/SleGadgetEdit';
// T-018: Abandoned-work governance gadget (read-only, D-016/T-021)
import { AbandonedGadgetView } from './abandoned/AbandonedGadgetView';
import { AbandonedGadgetEdit } from './abandoned/AbandonedGadgetEdit';
// T-042 P1: generic Reporting Engine gadget (View = ReportView, Edit = ReportBuilder)
import { ReportView } from './report/ReportView';
import { ReportBuilder } from './report/ReportBuilder';

// Force the ADS light-theme ground (elevation.surface.sunken) via token() so the
// gadget iframe matches the light dashboard. Module scope: survives theme-init issues.
document.body.style.background = token('elevation.surface.sunken');

// One bundle for all dashboard gadgets. Forge injects context; dispatch on key + entryPoint.
async function start() {
  await initTheme();
  const ctx = await view.getContext();
  const ext    = (ctx && ctx.extension) || {};
  const config = ext.gadgetConfiguration || {};
  const isEdit = ext.entryPoint === 'edit';
  const key    = ext.key || '';
  const el     = document.getElementById('root');

  let Component;
  if (key === 'gvl-chart') {
    Component = isEdit ? ChartGadgetEdit : ChartGadgetView;
  } else if (key === 'gvl-issue-list') {
    Component = isEdit ? IssueListEdit : IssueListView;
  } else if (key === 'gvl-controller') {
    Component = isEdit ? ControllerEdit : ControllerView;
  } else if (key === 'gvl-delivery') {
    Component = isEdit ? DeliveryGadgetEdit : DeliveryGadgetView;
  } else if (key === 'gvl-flow') {
    Component = isEdit ? FlowGadgetEdit : FlowGadgetView;
  } else if (key === 'gvl-hours') {
    Component = isEdit ? HoursGadgetEdit : HoursGadgetView;
  } else if (key === 'gvl-throughput') {
    Component = isEdit ? ThroughputGadgetEdit : ThroughputGadgetView;
  } else if (key === 'gvl-quality') {
    Component = isEdit ? QualityGadgetEdit : QualityGadgetView;
  } else if (key === 'gvl-ccb') {
    Component = isEdit ? CcbGadgetEdit : CcbGadgetView;
  } else if (key === 'gvl-sle') {
    Component = isEdit ? SleGadgetEdit : SleGadgetView;
  } else if (key === 'gvl-abandoned') {
    Component = isEdit ? AbandonedGadgetEdit : AbandonedGadgetView;
  } else if (key === 'gvl-report') {
    Component = isEdit ? ReportBuilder : ReportView;
  } else {
    Component = isEdit ? MetricTileEdit : MetricTileView;
  }

  createRoot(el).render(<Component config={config} />);
}
start();
