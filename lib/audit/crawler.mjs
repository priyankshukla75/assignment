import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import http from "node:http";
import https from "node:https";

const USER_AGENT = "AssignmentAuditBot";
const PAGE_TIMEOUT_MS = 8000;
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const MAX_PAGES = 6;

export class AuditError extends Error {
  constructor(message, retryable = false) {
    super(message);
    this.name = "AuditError";
    this.retryable = retryable;
  }
}

function isPublicIPv4(address) {
  const octets = address.split(".").map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const [a, b, c] = octets;
  return !(
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 168 || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}

function isPublicIPv6(address) {
  const normalized = address.toLowerCase();
  if (
    normalized === "::" ||
    normalized === "::1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    /^fe[89ab]/.test(normalized) ||
    normalized.startsWith("ff") ||
    normalized.startsWith("2001:db8:")
  ) return false;

  const mapped = normalized.match(/::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped) return isPublicIPv4(mapped[1]);
  const mappedHex = normalized.match(/::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const high = Number.parseInt(mappedHex[1], 16);
    const low = Number.parseInt(mappedHex[2], 16);
    return isPublicIPv4(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
  }
  return true;
}

function isPublicAddress(address) {
  const family = isIP(address);
  if (family === 4) return isPublicIPv4(address);
  if (family === 6) return isPublicIPv6(address);
  return false;
}

function validateUrlShape(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new AuditError("Enter a valid website URL.");
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new AuditError("Only public HTTP or HTTPS websites can be audited.");
  }
  if (url.username || url.password || !url.hostname) {
    throw new AuditError("The URL must not contain credentials.");
  }
  if (url.port && url.port !== (url.protocol === "https:" ? "443" : "80")) {
    throw new AuditError("Only standard HTTP and HTTPS ports are supported.");
  }
  if (
    url.hostname === "localhost" ||
    url.hostname.endsWith(".localhost") ||
    url.hostname.endsWith(".local") ||
    url.hostname.endsWith(".internal")
  ) {
    throw new AuditError("Private and local network hosts are not allowed.");
  }
  url.hash = "";
  return url;
}

async function getPublicAddresses(url) {
  let addresses;
  if (isIP(url.hostname)) {
    addresses = [{ address: url.hostname, family: isIP(url.hostname) }];
  } else {
    try {
      addresses = await lookup(url.hostname, { all: true, verbatim: true });
    } catch {
      throw new AuditError("The website domain could not be resolved.", true);
    }
  }
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new AuditError("The domain must resolve only to public IP addresses.");
  }
  return addresses;
}

function requestOnce(url, addresses) {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? https : http;
    const lookupPinned = (_hostname, options, callback) => {
      if (options?.all) {
        callback(null, addresses.map((item) => ({ address: item.address, family: item.family })));
      } else {
        callback(null, addresses[0].address, addresses[0].family);
      }
    };
    const startedAt = Date.now();
    const request = transport.request(url, {
      method: "GET",
      lookup: lookupPinned,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/xml,text/plain,*/*;q=0.5",
        "Accept-Encoding": "identity",
      },
    }, (response) => {
      const status = response.statusCode ?? 0;
      const location = response.headers.location;
      if ([301, 302, 303, 307, 308].includes(status) && location) {
        response.resume();
        resolve({
          status,
          location,
          headers: response.headers,
          body: Buffer.alloc(0),
          durationMs: Date.now() - startedAt,
        });
        return;
      }

      const chunks = [];
      let totalBytes = 0;
      response.on("data", (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes > MAX_PAGE_BYTES) {
          request.destroy(new AuditError("The page exceeded the 2 MB response limit."));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => resolve({
        status,
        headers: response.headers,
        body: Buffer.concat(chunks),
        durationMs: Date.now() - startedAt,
      }));
      response.on("error", reject);
    });

    request.setTimeout(PAGE_TIMEOUT_MS, () => {
      request.destroy(new AuditError("The website request timed out.", true));
    });
    request.on("error", (error) => {
      if (error instanceof AuditError) reject(error);
      else reject(new AuditError("The website could not be reached.", true));
    });
    request.end();
  });
}

async function safeFetch(input, rootHostname, maxRedirects = 3, robotsRules = null) {
  let current = validateUrlShape(input);
  for (let redirects = 0; redirects <= maxRedirects; redirects += 1) {
    if (rootHostname && current.hostname !== rootHostname) {
      throw new AuditError("Cross-domain redirects are not followed.");
    }
    if (robotsRules && !robotsAllows(`${current.pathname || "/"}${current.search}`, robotsRules)) {
      throw new AuditError("robots.txt disallows the requested page.");
    }
    const addresses = await getPublicAddresses(current);
    const response = await requestOnce(current, addresses);
    if (!response.location) {
      return { ...response, url: current, text: response.body.toString("utf8") };
    }
    if (redirects === maxRedirects) throw new AuditError("The website redirected too many times.");
    current = validateUrlShape(new URL(response.location, current).toString());
  }
  throw new AuditError("The website redirected too many times.");
}

function decodeEntities(value) {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;|&apos;/gi, "'");
}

function attr(tag, name) {
  const match = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>]+))`, "i"));
  return decodeEntities(match?.[1] ?? match?.[2] ?? match?.[3] ?? "");
}

function textContent(value) {
  return decodeEntities(value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
}

function getDescription(html) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if (attr(tag, "name").toLowerCase() === "description") return attr(tag, "content");
  }
  return "";
}

function getHeadings(html) {
  const headings = [];
  for (const match of html.matchAll(/<(h[1-6])\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)) {
    headings.push({ level: Number(match[1].slice(1)), text: textContent(match[2]) });
  }
  return headings;
}

function hasSchemaOrg(html) {
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (attr(match[1], "type").toLowerCase() !== "application/ld+json") continue;
    try {
      const json = JSON.parse(match[2]);
      const serialized = JSON.stringify(json);
      if (/schema\.org/i.test(serialized)) return true;
    } catch {
      continue;
    }
  }
  return false;
}

function parsePage(html, url, status, durationMs, byteSize) {
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
  const headings = getHeadings(html);
  const images = [...html.matchAll(/<img\b[^>]*>/gi)].map((match) => attr(match[0], "alt"));
  const links = [];
  for (const match of html.matchAll(/<a\b[^>]*>/gi)) {
    const href = attr(match[0], "href");
    if (href && links.length < 100) links.push(href);
  }
  return {
    url: url.toString(),
    status,
    durationMs,
    byteSize,
    title: textContent(titleMatch?.[1] ?? ""),
    description: getDescription(html),
    headings,
    imageCount: images.length,
    imagesMissingAlt: images.filter((alt) => !alt.trim()).length,
    links,
    hasSchemaOrg: hasSchemaOrg(html),
  };
}

function parseRobots(text, userAgent = "assignmentauditbot") {
  const groups = [];
  let group = null;
  let crawlDelayMs = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split("#", 1)[0].trim();
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (key === "user-agent") {
      if (!group || group.hasRules) {
        group = { agents: [], rules: [], sitemaps: [], hasRules: false };
        groups.push(group);
      }
      group.agents.push(value.toLowerCase());
    } else if (group && (key === "allow" || key === "disallow")) {
      group.hasRules = true;
      if (value) group.rules.push({ allow: key === "allow", path: value });
    } else if (group && key === "crawl-delay") {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds >= 0) crawlDelayMs = Math.max(crawlDelayMs, seconds * 1000);
    } else if (group && key === "sitemap" && value) {
      group.sitemaps.push(value);
    }
  }

  const matched = groups.filter((item) => item.agents.some((agent) => agent !== "*" && userAgent.startsWith(agent)));
  const longestMatch = matched.reduce((longest, item) => Math.max(longest, ...item.agents.map((agent) => agent.length)), 0);
  const selected = matched.length
    ? matched.filter((item) => item.agents.some((agent) => agent.length === longestMatch))
    : groups.filter((item) => item.agents.includes("*"));
  return {
    rules: selected.flatMap((item) => item.rules),
    sitemaps: groups.flatMap((item) => item.sitemaps),
    crawlDelayMs,
  };
}

function robotsAllows(pathname, rules) {
  const matches = rules.filter((rule) => {
    const endAnchored = rule.path.endsWith("$");
    const pattern = endAnchored ? rule.path.slice(0, -1) : rule.path;
    const expression = pattern
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*");
    const matcher = new RegExp(`^${expression}${endAnchored ? "$" : ".*$"}`);
    return matcher.test(pathname);
  });
  matches.sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow));
  return matches.length === 0 || matches[0].allow;
}

function addIssue(issues, category, severity, title, details, url = undefined) {
  issues.push({ category, severity, title, details, ...(url ? { url } : {}) });
}

function scoreReport(pages, robotsAvailable, sitemapFound, issues, baseUrl) {
  const allStatusesOk = pages.length > 0 && pages.every((page) => page.status >= 200 && page.status < 400);
  const https = baseUrl.protocol === "https:" && pages.every((page) => page.url.startsWith("https:"));
  const averageDuration = pages.length
    ? pages.reduce((sum, page) => sum + page.durationMs, 0) / pages.length
    : 0;
  const averageBytes = pages.length
    ? pages.reduce((sum, page) => sum + page.byteSize, 0) / pages.length
    : 0;
  const allTitles = pages.length > 0 && pages.every((page) => page.title.length > 0);
  const titleLengthsOk = pages.length > 0 && pages.every((page) => page.title.length >= 10 && page.title.length <= 60);
  const allDescriptions = pages.length > 0 && pages.every((page) => page.description.length > 0);
  const descriptionsLengthOk = pages.length > 0 && pages.every((page) => page.description.length <= 160);
  const allHaveOneH1 = pages.length > 0 && pages.every((page) => page.headings.filter((heading) => heading.level === 1).length === 1);
  const allImagesHaveAlt = pages.every((page) => page.imagesMissingAlt === 0);
  const allHaveStructuredData = pages.some((page) => page.hasSchemaOrg);
  const internalLinkCount = pages.reduce((sum, page) => sum + page.links.length, 0);

  const scores = {
    technical: Math.round(
      (https ? 30 : 0) +
      (allStatusesOk ? 30 : 0) +
      (averageDuration <= 2000 ? 20 : averageDuration <= 4000 ? 10 : 0) +
      (averageBytes <= 500_000 ? 20 : averageBytes <= 1_500_000 ? 10 : 0),
    ),
    content: Math.round(
      (allTitles ? 30 : 0) +
      (titleLengthsOk ? 20 : 0) +
      (allDescriptions ? 30 : 0) +
      (descriptionsLengthOk ? 20 : 0),
    ),
    accessibility: Math.round(
      (allHaveOneH1 ? 40 : 0) +
      (allImagesHaveAlt ? 40 : 0) +
      (pages.some((page) => new Set(page.headings.map((heading) => heading.level)).size > 1) ? 20 : 0),
    ),
    crawlability: Math.round(
      (robotsAvailable ? 20 : 0) +
      (sitemapFound ? 25 : 0) +
      (internalLinkCount > 0 ? 25 : 0) +
      (allHaveStructuredData ? 30 : 0),
    ),
  };
  const overallScore = Math.round(Object.values(scores).reduce((sum, score) => sum + score, 0) / 4);

  if (!https) addIssue(issues, "technical", "high", "HTTPS is not consistently used", "Serve every audited page over HTTPS.", baseUrl.toString());
  if (!allStatusesOk) addIssue(issues, "technical", "high", "Some pages returned an error", "Review the status codes in the page results.");
  if (averageDuration > 2000) addIssue(issues, "technical", "medium", "Pages respond slowly", `Average response time was ${Math.round(averageDuration)} ms.`);
  if (averageBytes > 500_000) addIssue(issues, "technical", "low", "Pages are large", `Average downloaded page size was ${Math.round(averageBytes / 1024)} KB.`);
  if (!allTitles) addIssue(issues, "content", "medium", "A page is missing a title", "Add a concise, unique title to each page.");
  if (!titleLengthsOk) addIssue(issues, "content", "low", "Review title lengths", "Aim for descriptive page titles around 10–60 characters.");
  if (!allDescriptions) addIssue(issues, "content", "medium", "A page is missing a meta description", "Add a useful summary description to each page.");
  if (!descriptionsLengthOk) addIssue(issues, "content", "low", "Review meta description lengths", "Keep descriptions concise; this audit uses a 160-character guideline.");
  if (!allHaveOneH1) addIssue(issues, "accessibility", "medium", "Pages should have one primary heading", "Use one descriptive H1 heading per page.");
  if (!allImagesHaveAlt) addIssue(issues, "accessibility", "high", "Some images lack alternative text", "Add meaningful alt text, or alt=\"\" for decorative images.");
  if (!robotsAvailable) addIssue(issues, "crawlability", "low", "robots.txt was not found", "Publish a robots.txt file to communicate crawl rules.");
  if (!sitemapFound) addIssue(issues, "crawlability", "low", "sitemap.xml was not found", "Publish a sitemap and reference it in robots.txt.");
  if (!allHaveStructuredData) addIssue(issues, "content", "low", "Schema.org structured data was not detected", "Consider adding valid JSON-LD for relevant content.");

  return {
    overallScore,
    scores,
    pagesScanned: pages.length,
    pages,
    checks: {
      https,
      allStatusesOk,
      averageResponseMs: Math.round(averageDuration),
      averagePageBytes: Math.round(averageBytes),
      robotsTxtFound: robotsAvailable,
      sitemapFound,
      schemaOrgFound: allHaveStructuredData,
    },
    issues,
  };
}

async function readRobots(baseUrl) {
  const robotsUrl = new URL("/robots.txt", baseUrl);
  const response = await safeFetch(robotsUrl.toString(), baseUrl.hostname);
  if (response.status === 404) return { available: false, disallowed: [], sitemaps: [] };
  if (response.status === 401 || response.status === 403) {
    return { available: true, disallowed: ["/"], sitemaps: [] };
  }
  if (response.status >= 500 || response.status === 429) {
    throw new AuditError(`robots.txt returned HTTP ${response.status}.`, true);
  }
  if (response.status < 200 || response.status >= 400) {
    throw new AuditError(`robots.txt returned HTTP ${response.status}.`);
  }
  const parsed = parseRobots(response.text);
  return {
    available: true,
    rules: parsed.rules,
    sitemaps: parsed.sitemaps,
    crawlDelayMs: parsed.crawlDelayMs,
  };
}

function sameOriginLinks(page, origin) {
  const found = [];
  for (const href of page.links) {
    if (/^(?:mailto:|tel:|javascript:|data:)/i.test(href) || href.startsWith("#")) continue;
    try {
      const link = new URL(href, origin);
      link.hash = "";
      if (link.origin === origin.origin && !found.some((item) => item.toString() === link.toString())) {
        found.push(link);
      }
    } catch {
      continue;
    }
  }
  return found;
}

function retainInternalLinkSample(page, origin) {
  page.links = sameOriginLinks(page, origin)
    .slice(0, 50)
    .map((link) => link.toString());
}

export async function validatePublicWebsiteUrl(input) {
  const url = validateUrlShape(input.trim());
  const robots = await readRobots(url);
  if (!robotsAllows(`${url.pathname || "/"}${url.search}`, robots.rules ?? [])) {
    throw new AuditError("robots.txt disallows the homepage test request.");
  }
  const response = await safeFetch(url.toString(), url.hostname, 3, robots.rules ?? []);
  if (!robotsAllows(`${response.url.pathname || "/"}${response.url.search}`, robots.rules ?? [])) {
    throw new AuditError("robots.txt disallows the redirected homepage.");
  }
  if (response.status < 200 || response.status >= 400) {
    const retryable = response.status === 429 || response.status >= 500;
    throw new AuditError(`The website returned HTTP ${response.status}.`, retryable);
  }
  const contentType = String(response.headers["content-type"] ?? "").toLowerCase();
  if (contentType && !contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) {
    throw new AuditError("The URL must serve an HTML page.");
  }
  return { normalizedUrl: response.url.toString() };
}

export async function auditWebsite(input) {
  const baseUrl = validateUrlShape(input);
  const robots = await readRobots(baseUrl);
  const issues = [];
  if (!robots.available) addIssue(issues, "crawlability", "low", "robots.txt was not found", "The audit proceeds without robots rules.");

  const pageUrls = [baseUrl];
  if (!robotsAllows(`${baseUrl.pathname || "/"}${baseUrl.search}`, robots.rules ?? [])) {
    throw new AuditError("robots.txt disallows crawling the homepage.");
  }
  const firstResponse = await safeFetch(baseUrl.toString(), baseUrl.hostname, 3, robots.rules ?? []);
  if (firstResponse.status === 429 || firstResponse.status >= 500) {
    throw new AuditError(`The homepage returned HTTP ${firstResponse.status}.`, true);
  }
  if (firstResponse.status < 200 || firstResponse.status >= 400) {
    throw new AuditError(`The homepage returned HTTP ${firstResponse.status}.`);
  }
  const homepageType = String(firstResponse.headers["content-type"] ?? "").toLowerCase();
  if (homepageType && !homepageType.includes("text/html") && !homepageType.includes("application/xhtml+xml")) {
    throw new AuditError("The homepage did not return an HTML document.");
  }
  const firstPage = parsePage(
    firstResponse.text,
    firstResponse.url,
    firstResponse.status,
    firstResponse.durationMs,
    firstResponse.body.length,
  );
  retainInternalLinkSample(firstPage, firstResponse.url);
  const internalCandidates = sameOriginLinks(firstPage, firstResponse.url)
    .filter((link) => robotsAllows(`${link.pathname}${link.search}`, robots.rules ?? []))
    .slice(0, MAX_PAGES - 1);
  pageUrls.push(...internalCandidates);

  const pages = [firstPage];
  for (const pageUrl of internalCandidates) {
    await new Promise((resolve) => setTimeout(resolve, Math.max(200, robots.crawlDelayMs ?? 0)));
    try {
      const response = await safeFetch(pageUrl.toString(), baseUrl.hostname, 3, robots.rules ?? []);
      if (response.status === 429 || response.status >= 500) {
        throw new AuditError(`A page returned HTTP ${response.status}.`, true);
      }
      if (response.status < 200 || response.status >= 400) {
        addIssue(issues, "technical", "medium", "An internal page returned an error", `HTTP ${response.status}.`, pageUrl.toString());
        const page = parsePage(response.text, response.url, response.status, response.durationMs, response.body.length);
        retainInternalLinkSample(page, response.url);
        pages.push(page);
        continue;
      }
      const contentType = String(response.headers["content-type"] ?? "").toLowerCase();
      if (contentType && !contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) {
        addIssue(issues, "content", "low", "An internal URL did not return HTML", "Audit only supports HTML pages.", pageUrl.toString());
        continue;
      }
      const page = parsePage(response.text, response.url, response.status, response.durationMs, response.body.length);
      retainInternalLinkSample(page, response.url);
      pages.push(page);
    } catch (error) {
      if (error instanceof AuditError && error.retryable) throw error;
      addIssue(
        issues,
        "technical",
        "medium",
        "An internal page could not be reached",
        error instanceof Error ? error.message : "Request failed.",
        pageUrl.toString(),
      );
    }
  }

  const declaredSitemaps = (robots.sitemaps ?? [])
    .map((item) => {
      try {
        const sitemap = new URL(item, baseUrl);
        return sitemap.origin === baseUrl.origin ? sitemap : null;
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  const sitemapUrls = [...declaredSitemaps, new URL("/sitemap.xml", baseUrl)];
  let sitemapFound = false;
  for (const sitemapUrl of sitemapUrls) {
    try {
      const sitemap = await safeFetch(sitemapUrl.toString(), baseUrl.hostname, 3, robots.rules ?? []);
      if (sitemap.status >= 200 && sitemap.status < 300 && /<urlset|<sitemapindex/i.test(sitemap.text)) {
        sitemapFound = true;
        break;
      }
      if (sitemap.status === 429 || sitemap.status >= 500) {
        throw new AuditError(`sitemap.xml returned HTTP ${sitemap.status}.`, true);
      }
    } catch (error) {
      if (error instanceof AuditError && error.retryable) throw error;
    }
  }

  const report = scoreReport(pages, robots.available, sitemapFound, issues, firstResponse.url);
  return {
    ...report,
    auditedAt: new Date().toISOString(),
    targetUrl: firstResponse.url.toString(),
    robotsRulesApplied: robots.rules?.length ?? 0,
    internalLinksConsidered: pageUrls.length - 1,
  };
}

function mockSuggestions(report) {
  return report.issues.slice(0, 7).map((issue) => ({
    category: issue.category,
    title: issue.title,
    action: issue.details,
  }));
}

export async function generateSuggestions(report) {
  const apiKey = process.env.OPENROUTER_API_KEY ?? process.env.OR_key;
  const model = process.env.AI_MODEL ?? process.env.MODEL;
  if (!apiKey || !model) {
    return { provider: "mock", model: null, suggestions: mockSuggestions(report) };
  }

  let response;
  try {
    response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
        "X-Title": "Website Audit Assistant",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content: "Return only JSON with a suggestions array. Each item must have category, title, and action. Give specific, prioritized, practical improvements based only on the supplied audit report.",
          },
          { role: "user", content: JSON.stringify(report) },
        ],
      }),
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new AuditError("The AI suggestion service could not be reached.", true);
  }
  if (!response.ok) {
    throw new AuditError(`The AI suggestion service returned HTTP ${response.status}.`, response.status === 429 || response.status >= 500);
  }

  const result = await response.json();
  const content = result.choices?.[0]?.message?.content;
  try {
    const parsed = JSON.parse(content);
    if (!Array.isArray(parsed.suggestions)) throw new Error("Missing suggestions.");
    return { provider: "openrouter", model, suggestions: parsed.suggestions.slice(0, 10) };
  } catch {
    throw new AuditError("The AI suggestion service returned an invalid response.", true);
  }
}
