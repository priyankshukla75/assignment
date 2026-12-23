export class AuditError extends Error {
  retryable: boolean;
  constructor(message: string, retryable?: boolean);
}

export type AuditIssue = {
  category: string;
  severity: string;
  title: string;
  details: string;
  url?: string;
};

export type AuditReport = {
  overallScore: number;
  scores: Record<string, number>;
  pagesScanned: number;
  pages: Array<{
    url: string;
    status: number;
    durationMs: number;
    byteSize: number;
    title: string;
    description: string;
    headings: Array<{ level: number; text: string }>;
    imageCount: number;
    imagesMissingAlt: number;
    links: string[];
    hasSchemaOrg: boolean;
  }>;
  checks: {
    https: boolean;
    allStatusesOk: boolean;
    averageResponseMs: number;
    averagePageBytes: number;
    robotsTxtFound: boolean;
    sitemapFound: boolean;
    schemaOrgFound: boolean;
  };
  issues: AuditIssue[];
  auditedAt: string;
  targetUrl: string;
  robotsRulesApplied: number;
  internalLinksConsidered: number;
};

export function validatePublicWebsiteUrl(input: string): Promise<{ normalizedUrl: string }>;
export function auditWebsite(input: string): Promise<AuditReport>;
export function generateSuggestions(report: AuditReport): Promise<{
  provider: string;
  model: string | null;
  suggestions: Array<{ category: string; title: string; action: string }>;
}>;
