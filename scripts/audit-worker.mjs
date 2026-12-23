import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { auditWebsite, AuditError, generateSuggestions } from "../lib/audit/crawler.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const envPath = path.join(root, ".env.local");
if (fs.existsSync(envPath)) {
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    value = value.replace(/^(['"])(.*)\1$/, "$2");
    if (!process.env[key]) process.env[key] = value;
  }
}

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required to run the audit worker.");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: new URL(process.env.DATABASE_URL).hostname === "localhost" ? false : true,
});
const scheduleMinutes = { daily: 1440, hourly: 60, every_15_minutes: 15 };
const planLimits = {
  free: { minMinutes: 1440, priority: 1 },
  pro: { minMinutes: 60, priority: 5 },
  business: { minMinutes: 15, priority: 10 },
};

async function enqueueDueRuns() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const due = await client.query(
      `SELECT w.website_id, w.schedule, w.next_run_at, s.plan
       FROM websites w
       JOIN users u ON u.user_id = w.user_id AND u.disabled = FALSE
       LEFT JOIN subscriptions s ON s.user_id = w.user_id
       WHERE w.enabled = TRUE AND w.paused = FALSE
         AND w.next_run_at <= CURRENT_TIMESTAMP
         AND COALESCE(s.status, 'active') = 'active'
       ORDER BY w.next_run_at ASC
       LIMIT 50
       FOR UPDATE OF w SKIP LOCKED`,
    );

    for (const website of due.rows) {
      const plan = planLimits[website.plan] ? website.plan : "free";
      const limit = planLimits[plan];
      let interval = scheduleMinutes[website.schedule] ?? 1440;
      if (interval < limit.minMinutes) interval = limit.minMinutes;

      const scheduledFor = new Date(website.next_run_at);
      const runKey = `scheduled:${scheduledFor.toISOString()}`;
      await client.query(
        `INSERT INTO audit_runs (website_id, run_key, source, status, priority, scheduled_for)
         VALUES ($1, $2, 'scheduled', 'queued', $3, $4)
         ON CONFLICT (website_id, run_key) DO NOTHING`,
        [website.website_id, runKey, limit.priority, scheduledFor],
      );
      await client.query(
        `UPDATE websites
         SET next_run_at = CURRENT_TIMESTAMP + make_interval(mins => $2::integer),
             updated_at = CURRENT_TIMESTAMP
         WHERE website_id = $1`,
        [website.website_id, interval],
      );
    }

    await client.query("COMMIT");
    return due.rowCount ?? 0;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function recoverStaleRuns() {
  await pool.query(
    `UPDATE audit_runs
     SET status = 'queued', locked_at = NULL, next_attempt_at = CURRENT_TIMESTAMP,
         failure_reason = 'Worker lease expired; safely retrying.'
     WHERE status = 'running' AND locked_at < CURRENT_TIMESTAMP - INTERVAL '5 minutes'
       AND attempt < max_attempts`,
  );
  await pool.query(
    `UPDATE audit_runs
     SET status = 'failed', locked_at = NULL, completed_at = CURRENT_TIMESTAMP,
         failure_reason = 'Worker lease expired after the final attempt.'
     WHERE status = 'running' AND locked_at < CURRENT_TIMESTAMP - INTERVAL '5 minutes'
       AND attempt >= max_attempts`,
  );
}

async function claimRun() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const queued = await client.query(
      `SELECT run_id
       FROM audit_runs
       WHERE status = 'queued' AND next_attempt_at <= CURRENT_TIMESTAMP
       ORDER BY priority DESC, created_at ASC
       LIMIT 1
       FOR UPDATE SKIP LOCKED`,
    );
    const runId = queued.rows[0]?.run_id;
    if (!runId) {
      await client.query("COMMIT");
      return null;
    }
    const claimed = await client.query(
      `UPDATE audit_runs
       SET status = 'running', attempt = attempt + 1,
           locked_at = CURRENT_TIMESTAMP, started_at = COALESCE(started_at, CURRENT_TIMESTAMP)
       WHERE run_id = $1
       RETURNING *`,
      [runId],
    );
    await client.query("COMMIT");
    return claimed.rows[0] ?? null;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function finishRun(run, status, error) {
  const retryable = error instanceof AuditError && error.retryable;
  const shouldRetry = status === "failed" && retryable && run.attempt < run.max_attempts;
  if (shouldRetry) {
    const delaySeconds = Math.min(3600, 30 * (2 ** (run.attempt - 1)));
    await pool.query(
      `UPDATE audit_runs
       SET status = 'queued', locked_at = NULL,
           next_attempt_at = CURRENT_TIMESTAMP + make_interval(secs => $2::integer),
           failure_reason = $3
       WHERE run_id = $1`,
      [run.run_id, delaySeconds, error.message],
    );
    console.warn(`Audit run ${run.run_id} will retry in ${delaySeconds}s: ${error.message}`);
    return;
  }

  await pool.query(
    `UPDATE audit_runs
     SET status = 'failed', locked_at = NULL, completed_at = CURRENT_TIMESTAMP,
         failure_reason = $2
     WHERE run_id = $1`,
    [run.run_id, error instanceof Error ? error.message : "Audit failed for an unknown reason."],
  );
}

async function processRun(run) {
  const heartbeat = setInterval(() => {
    pool.query(
      "UPDATE audit_runs SET locked_at = CURRENT_TIMESTAMP WHERE run_id = $1 AND status = 'running'",
      [run.run_id],
    ).catch((error) => console.error(`Could not renew audit run ${run.run_id}:`, error));
  }, 60_000);
  heartbeat.unref();
  try {
    const websiteResult = await pool.query(
      `SELECT w.url, w.enabled, w.paused, u.disabled, s.plan, s.status AS subscription_status
       FROM websites w
       JOIN users u ON u.user_id = w.user_id
       LEFT JOIN subscriptions s ON s.user_id = w.user_id
       WHERE w.website_id = $1`,
      [run.website_id],
    );
    const website = websiteResult.rows[0];
    if (!website) throw new AuditError("The website no longer exists.");
    if (website.disabled || !website.enabled || website.paused) throw new AuditError("The website is disabled or paused.");

    let report = run.report;
    if (!report) {
      report = await auditWebsite(website.url);
      await pool.query("UPDATE audit_runs SET report = $2::jsonb WHERE run_id = $1", [
        run.run_id,
        JSON.stringify(report),
      ]);
    }

    const plan = website.subscription_status === "active" && website.plan ? website.plan : "free";
    const suggestions = plan === "free"
      ? { provider: "unavailable_on_free", model: null, suggestions: [] }
      : await generateSuggestions(report);
    await pool.query(
      `UPDATE audit_runs
       SET status = 'completed', locked_at = NULL, completed_at = CURRENT_TIMESTAMP,
           failure_reason = NULL, report = $2::jsonb, ai_suggestions = $3::jsonb
       WHERE run_id = $1`,
      [run.run_id, JSON.stringify(report), JSON.stringify(suggestions)],
    );
    console.log(`Completed audit run ${run.run_id} (${report.overallScore}/100).`);
  } catch (error) {
    await finishRun(run, "failed", error);
  } finally {
    clearInterval(heartbeat);
  }
}

async function main() {
  const runOnce = process.argv.includes("--once");
  console.log("Website audit worker started.");
  do {
    try {
      await recoverStaleRuns();
      await enqueueDueRuns();
      const run = await claimRun();
      if (run) await processRun(run);
      else if (!runOnce) await new Promise((resolve) => setTimeout(resolve, 3000));
    } catch (error) {
      console.error("Audit worker cycle failed:", error);
      if (!runOnce) await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  } while (!runOnce);
}

main()
  .catch((error) => {
    console.error("Audit worker stopped:", error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
