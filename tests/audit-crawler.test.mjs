import assert from "node:assert/strict";
import test from "node:test";
import { AuditError, validatePublicWebsiteUrl } from "../lib/audit/crawler.mjs";

test("website validation rejects non-web protocols", async () => {
  await assert.rejects(
    validatePublicWebsiteUrl("file:///etc/passwd"),
    (error) => error instanceof AuditError && /HTTP or HTTPS/.test(error.message),
  );
});

test("website validation rejects local and private network targets", async () => {
  await assert.rejects(
    validatePublicWebsiteUrl("https://localhost/"),
    (error) => error instanceof AuditError && /Private and local/.test(error.message),
  );
  await assert.rejects(
    validatePublicWebsiteUrl("http://127.0.0.1/"),
    (error) => error instanceof AuditError && /public IP/.test(error.message),
  );
});

test("website validation rejects non-standard ports", async () => {
  await assert.rejects(
    validatePublicWebsiteUrl("https://example.com:8443/"),
    (error) => error instanceof AuditError && /standard HTTP and HTTPS ports/.test(error.message),
  );
});
