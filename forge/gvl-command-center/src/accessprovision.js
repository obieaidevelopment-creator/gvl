// ACCESS project auto-provisioning (Phase 2) v2.
// Fires on avi:jira:updated:issue; provisions or revokes module group membership
// when the Approval Decision field is set to "Approved" by an authorised approver.
import api, { route, storage, fetch } from '@forge/api';
import { jira, logEvent } from './lib';
import { isManagedGroup, groupForProjectId, ALL_ACCESS_GROUP } from './lib/accessmodel';

const ACCESS_PROJECT_KEY = 'ACCESS';

// Field IDs — set once during ACCESS project build (2026-06-29).
const CF_REQUESTED_FOR = 'customfield_10950';   // User Picker (multiple users)
const CF_TARGET_MODULE  = 'customfield_10947';   // Select: CVI/MVL/PTF/EIA/VFD/All Access
const CF_ACCESS_TYPE    = 'customfield_10948';   // Select: Grant / Revoke
const CF_APPROVAL_DEC   = 'customfield_10951';   // Select: Pending/Approved/Provisioned/Rejected

const SANDBOX_BASE = 'https://globalvetlink-sandbox.atlassian.net';

// Determine target group name from the Target Module field value.
function resolveTargetGroup(moduleValue) {
  if (!moduleValue) return null;
  if (moduleValue === 'All Access') return ALL_ACCESS_GROUP;
  return groupForProjectId(moduleValue); // returns ugvl-access-<module> or null
}

// Call the Jira Group Member API via the stored SA admin token (Basic auth).
// Forge asApp() cannot add group members (IdP 403); the SA token path is the
// proven workaround from Phase 1 group-management work.
async function callGroupApi(method, groupName, accountId) {
  const adminEmail = process.env.GROUP_ADMIN_EMAIL;
  const adminToken = process.env.GROUP_ADMIN_TOKEN;
  if (!adminEmail || !adminToken) throw new Error('GROUP_ADMIN_* env vars not set');

  const auth = Buffer.from(`${adminEmail}:${adminToken}`).toString('base64');
  const headers = {
    Authorization: `Basic ${auth}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  let url;
  let opts;
  if (method === 'POST') {
    url = `${SANDBOX_BASE}/rest/api/3/group/user?groupname=${encodeURIComponent(groupName)}`;
    opts = { method: 'POST', headers, body: JSON.stringify({ accountId }) };
  } else {
    url = `${SANDBOX_BASE}/rest/api/3/group/user?groupname=${encodeURIComponent(groupName)}&accountId=${encodeURIComponent(accountId)}`;
    opts = { method: 'DELETE', headers };
  }

  const res = await fetch(url, opts);
  return { ok: res.ok, status: res.status };
}

// Main trigger handler.
export async function onIssueUpdated(event) {
  try {
    const issueKey = event && event.issue && (event.issue.key || event.issue.id);
    const rawProjectKey = event && event.issue && event.issue.fields && event.issue.fields.project && event.issue.fields.project.key;
    // Always log entry so we know the trigger is firing.
    console.log(`[ACCESS] onIssueUpdated issueKey=${issueKey} projectKey=${rawProjectKey}`);

    if (!issueKey) return;

    // Extract project key from the issue key itself (e.g. ACCESS-3 → ACCESS) as fallback.
    const projectKey = rawProjectKey || (issueKey.includes('-') ? issueKey.split('-')[0] : null);
    if (projectKey !== ACCESS_PROJECT_KEY) return;

    // Filter: Approval Decision field must appear in this changelog.
    // Note: Forge avi:jira:updated:issue changelog only has from/to (option IDs),
    // NOT fromString/toString. We check field presence here, then read the current
    // issue value below to confirm it is "Approved".
    const changelog = (event.changelog && event.changelog.items) || [];
    const approvalTouched = changelog.find((c) => c.fieldId === CF_APPROVAL_DEC);
    if (!approvalTouched) return;

    // Idempotency: only provision once per issue.
    const storageKey = `access:provisioned:${issueKey}`;
    const existingRecord = await storage.get(storageKey);
    if (existingRecord) {
      console.log(`[ACCESS] ${issueKey}: already provisioned, skip`);
      return;
    }

    // Fetch the full issue for all request fields (and to confirm "Approved" value).
    const r = await jira('GET', route`/rest/api/3/issue/${issueKey}?fields=${CF_REQUESTED_FOR},${CF_TARGET_MODULE},${CF_ACCESS_TYPE},${CF_APPROVAL_DEC}`);
    if (!r.ok || !r.json) {
      console.error(`[ACCESS] ${issueKey}: fetch failed ${r.status}`);
      return;
    }
    const fields = r.json.fields || {};

    // Confirm the Approval Decision is currently "Approved" (not Pending/Rejected/etc.)
    const currentDecision = fields[CF_APPROVAL_DEC] && fields[CF_APPROVAL_DEC].value;
    if (currentDecision !== 'Approved') {
      console.log(`[ACCESS] ${issueKey}: current decision is '${currentDecision}', not Approved — skip`);
      return;
    }

    console.log(`[ACCESS] ${issueKey}: Approval Decision is Approved — provisioning`);

    // Parse request fields.
    const requestedUsers = (fields[CF_REQUESTED_FOR] || []).map((u) => u.accountId).filter(Boolean);
    const targetModuleVal = fields[CF_TARGET_MODULE] && fields[CF_TARGET_MODULE].value;
    const accessTypeVal   = fields[CF_ACCESS_TYPE]   && fields[CF_ACCESS_TYPE].value; // 'Grant' or 'Revoke'

    // Validate.
    const targetGroup = resolveTargetGroup(targetModuleVal);
    if (!targetGroup) {
      console.error(`[ACCESS] ${issueKey}: no valid Target Module ('${targetModuleVal}')`);
      await setApprovalDecision(issueKey, 'Rejected');
      return;
    }
    if (!isManagedGroup(targetGroup)) {
      // D11 allowlist — should never happen given resolveTargetGroup, but belt+suspenders
      console.error(`[ACCESS] ${issueKey}: group '${targetGroup}' not managed, refusing`);
      return;
    }
    if (!requestedUsers.length) {
      console.error(`[ACCESS] ${issueKey}: Requested For field is empty`);
      return;
    }

    const apiMethod = accessTypeVal === 'Revoke' ? 'DELETE' : 'POST';

    // Provision each user.
    const errors = [];
    for (const accountId of requestedUsers) {
      const result = await callGroupApi(apiMethod, targetGroup, accountId);
      if (!result.ok && result.status !== 200) {
        // 200 = already in group (for POST), treat as ok
        errors.push(`${accountId}: ${result.status}`);
        console.error(`[ACCESS] group API ${apiMethod} failed for ${accountId}: ${result.status}`);
      } else {
        console.log(`[ACCESS] ${accessTypeVal || 'granted'} ${accountId} → ${targetGroup}`);
      }
    }

    // Mark idempotency.
    await storage.set(storageKey, {
      issueKey,
      targetGroup,
      accessType: accessTypeVal,
      users: requestedUsers,
      errors,
    });

    // Update Approval Decision to Provisioned (or to Rejected on hard failure).
    const finalStatus = errors.length === requestedUsers.length ? 'Rejected' : 'Provisioned';
    await setApprovalDecision(issueKey, finalStatus);

    await logEvent('access', finalStatus.toLowerCase(), issueKey,
      `${accessTypeVal} ${requestedUsers.length} user(s) → ${targetGroup}${errors.length ? ` ERRORS:${errors.join(',')}` : ''}`);

    console.log(`[ACCESS] ${issueKey}: done, status=${finalStatus}, users=${requestedUsers.length}, errors=${errors.length}`);
  } catch (e) {
    console.error('[ACCESS] onIssueUpdated error', e && e.stack ? e.stack : e);
    await logEvent('access', 'failed', null, String(e).slice(0, 120));
  }
}

// Update the Approval Decision field on the issue.
async function setApprovalDecision(issueKey, value) {
  const res = await jira('PUT', route`/rest/api/3/issue/${issueKey}`,
    { fields: { [CF_APPROVAL_DEC]: { value } } });
  if (!res.ok) {
    console.error(`[ACCESS] setApprovalDecision(${value}) failed: ${res.status}`);
  }
}
