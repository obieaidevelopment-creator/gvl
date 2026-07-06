// T-053 follow-on (trigger-cap fix): generic error-isolated sequential job runner.
// Used by src/scheduleddispatch.js to fan a single daily scheduledTrigger out to several
// independent jobs WITHOUT changing any job's own cadence/behavior — only how they're invoked.
//
// Runs jobs IN SEQUENCE (not concurrently) so the aggregate wall-clock/ordering matches what
// separate daily triggers would have done, and so one job's storage/Jira writes never race
// another's. Each job is wrapped in its own try/catch: a job that throws is recorded as a
// failure but does NOT stop the remaining jobs from running (error isolation) — a single bad
// job (e.g. a transient Jira read failure) must not silently skip the other daily jobs.
//
// Pure: no @forge/api / storage imports, so it's fully unit-testable with plain async mocks.
export async function runIsolated(jobs) {
  const results = [];
  for (const { name, fn } of jobs) {
    try {
      // eslint-disable-next-line no-await-in-loop -- intentionally sequential, see header note
      const result = await fn();
      results.push({ name, ok: true, result });
    } catch (error) {
      const message = error instanceof Error ? error.message : error;
      results.push({ name, ok: false, error: message });
    }
  }
  return results;
}
