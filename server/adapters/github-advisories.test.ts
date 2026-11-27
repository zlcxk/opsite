import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildAdvisoryQuery,
  fetchGitHubAdvisories,
  normalizeGitHubEcosystem,
} from './github.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GitHub advisory ecosystem normalization', () => {
  it('accepts the lowercase values documented by GitHub', () => {
    for (const ecosystem of [
      'rubygems',
      'npm',
      'pip',
      'maven',
      'nuget',
      'composer',
      'go',
      'rust',
      'erlang',
      'actions',
      'pub',
      'other',
      'swift',
    ]) {
      expect(normalizeGitHubEcosystem(ecosystem)).toBe(ecosystem);
    }
  });

  it('maps display names that the API rejects to their API values', () => {
    expect(normalizeGitHubEcosystem('Go')).toBe('go');
    expect(normalizeGitHubEcosystem(' GOLANG ')).toBe('go');
    expect(normalizeGitHubEcosystem('PyPI')).toBe('pip');
    expect(normalizeGitHubEcosystem('Python')).toBe('pip');
    expect(normalizeGitHubEcosystem('NuGet')).toBe('nuget');
  });

  it('returns null for an empty ecosystem instead of sending a blank filter', () => {
    expect(normalizeGitHubEcosystem(undefined)).toBeNull();
    expect(normalizeGitHubEcosystem('   ')).toBeNull();
  });

  it('builds queries with the normalized ecosystem', () => {
    const query = buildAdvisoryQuery('helm.sh/helm/v3', 'Go');
    expect(query.get('affects')).toBe('helm.sh/helm/v3');
    expect(query.get('ecosystem')).toBe('go');
    expect(query.get('per_page')).toBe('100');
    expect(buildAdvisoryQuery('lodash', '').has('ecosystem')).toBe(false);
  });
});

describe('fetchGitHubAdvisories', () => {
  it('sends the lowercase ecosystem to the GitHub API and parses advisories', async () => {
    const requests: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        requests.push(String(input));
        return new Response(
          JSON.stringify([
            {
              ghsa_id: 'GHSA-hr2v-4r36-88hr',
              cve_id: 'CVE-2026-35206',
              summary: 'Helm Chart extraction output directory collapse',
              description: 'A crafted Chart can collapse paths.',
              severity: 'high',
              cvss: { score: 7.5 },
              html_url: 'https://github.com/advisories/GHSA-hr2v-4r36-88hr',
              published_at: '2026-11-01T00:00:00Z',
              updated_at: '2026-11-02T00:00:00Z',
              vulnerabilities: [
                {
                  package: { ecosystem: 'go', name: 'helm.sh/helm/v3' },
                  vulnerable_version_range: '< 3.20.2',
                  first_patched_version: { identifier: '3.20.2' },
                },
              ],
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const result = await fetchGitHubAdvisories({
      sourceId: 'source',
      softwareId: 'software',
      config: { package: 'helm.sh/helm/v3', ecosystem: 'Go' },
    });

    expect(requests).toHaveLength(1);
    expect(requests[0]).toContain('ecosystem=go');
    expect(requests[0]).not.toContain('ecosystem=Go');
    expect(result.itemCount).toBe(1);
    expect(result.advisories?.[0]).toMatchObject({
      identifier: 'CVE-2026-35206',
      severity: 'high',
      score: 7.5,
      fixedVersions: ['3.20.2'],
    });
  });
});