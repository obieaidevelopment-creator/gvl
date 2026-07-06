import api, { route } from '@forge/api';
import { searchJql, jira } from './lib';

function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.text) return node.text;
  if (node.content && Array.isArray(node.content)) {
    return node.content.map(adfToText).join(' ');
  }
  return '';
}

export async function scheduledCypressPoll() {
  console.log('[GVL-CYPRESS-POLL] starting poll execution');
  try {
    // 1. Fetch UGVL-3870 description
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/UGVL-3870?fields=description`);
    if (!res.ok) {
      console.error('[GVL-CYPRESS-POLL] Failed to fetch UGVL-3870 status:', res.status);
      return;
    }
    const issue = await res.json();
    
    // Parse token from ADF (Atlassian Document Format) or string
    const desc = issue.fields && issue.fields.description;
    const refreshToken = (typeof desc === 'string' ? desc : adfToText(desc)).trim();
    
    if (!refreshToken) {
      console.error('[GVL-CYPRESS-POLL] No refresh token found in UGVL-3870 description. Raw:', JSON.stringify(desc));
      return;
    }

    // 2. Refresh OAuth Token
    console.log('[GVL-CYPRESS-POLL] Refreshing Cypress OAuth token...');
    const tokenRes = await api.fetch('https://cloud.cypress.io/oauth/mcp/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      },
      body: `grant_type=refresh_token&client_id=cmcp_client_XFGcbQg2IKPwv2m-ESxEkYPFXSE-3aH5zz8wLJtf3l8&refresh_token=${encodeURIComponent(refreshToken)}`
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      console.error('[GVL-CYPRESS-POLL] Cypress token refresh failed:', tokenRes.status, errText);
      return;
    }

    const tokenData = await tokenRes.json();
    const newAccessToken = tokenData.access_token;
    const newRefreshToken = tokenData.refresh_token;

    // 3. Save new rotated refresh token back to UGVL-3870 as ADF
    console.log('[GVL-CYPRESS-POLL] Storing rotated refresh token in UGVL-3870...');
    const updateRes = await api.asApp().requestJira(route`/rest/api/3/issue/UGVL-3870`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          description: {
            type: 'doc',
            version: 1,
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    text: newRefreshToken
                  }
                ]
              }
            ]
          }
        }
      })
    });
    if (!updateRes.ok) {
      console.error('[GVL-CYPRESS-POLL] Failed to save new refresh token to UGVL-3870:', updateRes.status);
    }

    // 4. Query Cypress MCP for runs
    console.log('[GVL-CYPRESS-POLL] Querying Cypress MCP server...');
    const mcpRes = await api.fetch('https://mcp.cypress.io/mcp', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${newAccessToken}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json, text/event-stream',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/call',
        params: {
          name: 'cypress_get_runs',
          arguments: {
            project_id: 'qgoq9a',
            limit: 5
          }
        },
        id: 1
      })
    });

    if (!mcpRes.ok) {
      const errText = await mcpRes.text();
      console.error('[GVL-CYPRESS-POLL] Failed to query Cypress MCP:', mcpRes.status, errText);
      return;
    }

    const mcpText = await mcpRes.text();
    let runs = [];
    const lines = mcpText.split('\n');
    for (const line of lines) {
      if (line.startsWith('data:')) {
        try {
          const jsonStr = line.substring(5).trim();
          const parsed = JSON.parse(jsonStr);
          const contentText = parsed.result?.content?.[0]?.text;
          if (contentText) {
            const data = JSON.parse(contentText);
            runs = data.data || [];
            break;
          }
        } catch (e) {
          console.error('[GVL-CYPRESS-POLL] Error parsing SSE JSON:', e);
        }
      }
    }

    console.log(`[GVL-CYPRESS-POLL] Fetched ${runs.length} runs. Triggering Rule 3B webhook...`);
    if (runs.length === 0) {
      console.log('[GVL-CYPRESS-POLL] No runs found. Exiting.');
      return;
    }



    // 5. Process runs directly on Jira
    console.log('[GVL-CYPRESS-POLL] Querying Stories in status "In Test"...');
    const stories = await searchJql('project = UGVL AND issuetype = Story AND status = "In Test"', ['key', 'description']);
    console.log(`[GVL-CYPRESS-POLL] Found ${stories.length} stories in status "In Test".`);

    for (const story of stories) {
      const desc = story.fields && story.fields.description;
      const descText = typeof desc === 'string' ? desc : adfToText(desc);
      if (!descText) continue;

      // Find if any fetched run's commit_sha is in the description
      const matchedRun = runs.find(run => run.commit_sha && descText.includes(run.commit_sha));
      if (!matchedRun) continue;

      console.log(`[GVL-CYPRESS-POLL] Found matched run #${matchedRun.run_number} (${matchedRun.run_status}) for story ${story.key}`);

      if (matchedRun.run_status === 'passed') {
        // Transition all child QA Tasks to Done
        console.log(`[GVL-CYPRESS-POLL] Processing passed run for child QA Tasks of ${story.key}...`);
        const subtasks = await searchJql(`parent = ${story.key} AND issuetype = "QA Task" AND status != Done`, ['key', 'status']);
        for (const sub of subtasks) {
          const statusName = sub.fields && sub.fields.status && sub.fields.status.name;
          if (statusName === 'To Do') {
            console.log(`[GVL-CYPRESS-POLL] Transitioning subtask ${sub.key} from To Do to In Progress...`);
            await jira('POST', route`/rest/api/3/issue/${sub.key}/transitions`, { transition: { id: '2' } }); // Start Progress
          }
          console.log(`[GVL-CYPRESS-POLL] Transitioning subtask ${sub.key} to Done...`);
          await jira('POST', route`/rest/api/3/issue/${sub.key}/transitions`, { transition: { id: '3' } }); // Complete Sub-task

          // Post success comment to QA subtask
          const successComment = `h3. 🧪 Cypress E2E Test Execution Summary (Scheduled Poll)\n\n|| Metric || Value ||\n| *Run Number* | #${matchedRun.run_number} |\n| *Status* | ${matchedRun.run_status.toUpperCase()} |\n| *Commit SHA* | ${matchedRun.commit_sha.substring(0, 7)} |\n\n🔗 *View Full Cypress Log/Video/Screenshots:* ${matchedRun.run_url}`;
          await jira('POST', route`/rest/api/3/issue/${sub.key}/comment`, {
            body: {
              type: 'doc',
              version: 1,
              content: [{
                type: 'paragraph',
                content: [{
                  type: 'text',
                  text: successComment
                }]
              }]
            }
          });
        }
      } else if (matchedRun.run_status === 'failed') {
        // 1. Transition story to Failed Testing (ID: 8)
        console.log(`[GVL-CYPRESS-POLL] Transitioning story ${story.key} to Failed Testing...`);
        const transRes = await jira('POST', route`/rest/api/3/issue/${story.key}/transitions`, { transition: { id: '8' } }); // Fail Test
        if (!transRes.ok) {
          console.error(`[GVL-CYPRESS-POLL] Failed to transition story ${story.key}:`, transRes.status);
        }

        // 2. Set Blocked Reason customfield_10054 using ADF JSON
        console.log(`[GVL-CYPRESS-POLL] Setting Blocked Reason on story ${story.key}...`);
        const editRes = await jira('PUT', route`/rest/api/3/issue/${story.key}`, {
          fields: {
            customfield_10054: {
              type: 'doc',
              version: 1,
              content: [{
                type: 'paragraph',
                content: [{
                  type: 'text',
                  text: 'Cypress Automated Test Run Failed (Scheduled Poll)'
                }]
              }]
            }
          }
        });
        if (!editRes.ok) {
          console.error(`[GVL-CYPRESS-POLL] Failed to set Blocked Reason on story ${story.key}:`, editRes.status);
        }

        // 3. Post failure comment to Story
        console.log(`[GVL-CYPRESS-POLL] Posting failure comment to story ${story.key}...`);
        const failCommentStory = `🚨 *Cypress Validation Failed (Scheduled Poll):* Pull Request automated tests did not pass. Merging/Approval is blocked. See child QA Task for details.\n\n🔗 Cypress Run: [Run #${matchedRun.run_number}|${matchedRun.run_url}]`;
        await jira('POST', route`/rest/api/3/issue/${story.key}/comment`, {
          body: {
            type: 'doc',
            version: 1,
            content: [{
              type: 'paragraph',
              content: [{
                type: 'text',
                text: failCommentStory
              }]
            }]
          }
        });

        // 4. Post failure comment to child QA Tasks and transition from To Do to In Progress if needed
        console.log(`[GVL-CYPRESS-POLL] Processing failed run for child QA Tasks of ${story.key}...`);
        const subtasks = await searchJql(`parent = ${story.key} AND issuetype = "QA Task" AND status != Done`, ['key', 'status']);
        for (const sub of subtasks) {
          const statusName = sub.fields && sub.fields.status && sub.fields.status.name;
          if (statusName === 'To Do') {
            console.log(`[GVL-CYPRESS-POLL] Transitioning subtask ${sub.key} from To Do to In Progress...`);
            await jira('POST', route`/rest/api/3/issue/${sub.key}/transitions`, { transition: { id: '2' } }); // Start Progress
          }

          const failCommentQA = `h3. 🚨 Cypress E2E Test Execution FAILED (Scheduled Poll)\n\n|| Metric || Value ||\n| *Run Number* | #${matchedRun.run_number} |\n| *Status* | *${matchedRun.run_status.toUpperCase()}* 🔴 |\n| *Commit SHA* | ${matchedRun.commit_sha.substring(0, 7)} |\n\n🔗 *Review Failures in Cypress Cloud:* ${matchedRun.run_url}`;
          await jira('POST', route`/rest/api/3/issue/${sub.key}/comment`, {
            body: {
              type: 'doc',
              version: 1,
              content: [{
                type: 'paragraph',
                content: [{
                  type: 'text',
                  text: failCommentQA
                }]
              }]
            }
          });
        }
      }
    }

  } catch (err) {
    console.error('[GVL-CYPRESS-POLL] Critical error during polling:', err);
  }
}
