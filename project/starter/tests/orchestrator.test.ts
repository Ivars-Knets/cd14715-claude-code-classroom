import { beforeEach, describe, expect, it, vi } from 'vitest';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { CodeReviewOrchestrator } from '../src/orchestrator';
import { ErrorCodes, ReviewError, RateLimiter } from '../src/utils';
import type { ReviewReport } from '../src/types/report-types';
import ora from 'ora';


vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: vi.fn()
}));

vi.mock('ora', () => ({
  default: vi.fn(() => ({
    text: '',
    start: vi.fn().mockReturnThis(),
    stop: vi.fn().mockReturnThis(),
    fail: vi.fn().mockReturnThis(),
    succeed: vi.fn().mockReturnThis(),
    info: vi.fn().mockReturnThis()
  }))
}));

vi.mock('../src/agents', () => ({
  codeQualityAnalyzer: vi.fn(() => ({ name: 'code-quality-analyzer' })),
  testCoverageAnalyzer: vi.fn(() => ({ name: 'test-coverage-analyzer' })),
  refactoringSuggester: vi.fn(() => ({ name: 'refactoring-suggester' }))
}));

vi.mock('../src/config/mcp.config', () => ({
  mcpServersConfig: {
    github: { command: 'mock-github' },
    eslint: { command: 'mock-eslint' }
  }
}));

vi.mock('../src/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/utils')>();
  return {
    ...actual,
    withRetry: vi.fn( async (fn: () => Promise<unknown>) => fn() ),
    withRateLimit: vi.fn( async (_rateLimiter: RateLimiter, fn: () => Promise<unknown>) => fn() )
  };
});

const mockedQuery = vi.mocked(query);

const validReport: ReviewReport = {
  pullRequest: { owner: 'octocat', repo: 'hello-world', number: 42 },
  fileReviews: [],
  summary: {
    totalFiles: 0,
    overallScore: 0,
    criticalIssues: 0,
    highPriorityTests: 0,
    refactoringOpportunities: 0
  },
  recommendations: [],
  metadata: {
    analyzedAt: '2026-01-01T00:00:00.000Z',
    duration: 12,
    agentVersions: {}
  }
};

function mockQueryMessages(...messages: unknown[]): void {
  const result = (async function* () {
    yield* messages;
  })();
  mockedQuery.mockReturnValue(result as ReturnType<typeof query>);
}

const oraSpinner = ora('Loading');


describe('CodeReviewOrchestrator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Configuration', () => {
    it('should initialize with default options', () => {
      vi.importActual('../src/utils');
      const orchestrator = new CodeReviewOrchestrator();
      expect(orchestrator.rateLimiter.getStatus()).toEqual({
        activeRequests: 0,
        requestsInWindow: 0,
        tokensInWindow: 0,
        availableRequests: 50,
        availableTokens: 100000
      });
      expect(() => (orchestrator)).not.toThrow();
    });

    it('should accept custom rate limit configuration', () => {
      vi.importActual('../src/utils');
      const orchestrator = new CodeReviewOrchestrator({
        rateLimits: {
          maxRequestsPerMinute: 10,
          maxTokensPerMinute: 20000,
          maxConcurrent: 2
        }
      });

      expect(orchestrator.rateLimiter.getStatus()).toEqual({
        activeRequests: 0,
        requestsInWindow: 0,
        tokensInWindow: 0,
        availableRequests: 10,
        availableTokens: 20000
      });
    });
  });

  describe('reviewPullRequest', () => {
    it('should request PR files from GitHub MCP', async () => {
      mockQueryMessages({
        type: 'result',
        subtype: 'success',
        structured_output: validReport,
        loadingSpinner: oraSpinner
      });

      await new CodeReviewOrchestrator().reviewPullRequest('octocat', 'hello-world', 42, oraSpinner);

      const [request] = mockedQuery.mock.calls[0]!;
      expect(request.prompt).toContain('octocat');
      expect(request.prompt).toContain('hello-world');
      expect(request.prompt).toContain('42');
      expect(request.options.allowedTools).toContain('mcp__github__*');
      expect(request.options.mcpServers).toHaveProperty('github');
    });

    it('should register all 3 subagents for parallel analysis', async () => {
      mockQueryMessages({
        type: 'result',
        subtype: 'success',
        structured_output: validReport,
        loadingSpinner: oraSpinner
      });

      await new CodeReviewOrchestrator().reviewPullRequest('octocat', 'hello-world', 42, oraSpinner);

      const [request] = mockedQuery.mock.calls[0]!;
      expect(request.prompt).toContain('in parallel');
      expect(request.options.agents).toEqual({
        'code-quality-analyzer': { name: 'code-quality-analyzer' },
        'test-coverage-analyzer': { name: 'test-coverage-analyzer' },
        'refactoring-suggester': { name: 'refactoring-suggester' }
      });
    });

    it('should return the aggregated ReviewReport', async () => {
      mockQueryMessages({
        type: 'result',
        subtype: 'success',
        structured_output: validReport,
        loadingSpinner: oraSpinner
      });

      await expect(
        new CodeReviewOrchestrator().reviewPullRequest('octocat', 'hello-world', 42, oraSpinner)
      ).resolves.toEqual(validReport);
    });

    it('should reject output that does not match the Zod schema', async () => {
      mockQueryMessages({
        type: 'result',
        subtype: 'success',
        structured_output: { pullRequest: { owner: 'octocat' } },
        loadingSpinner: oraSpinner
      });

      await expect(
        new CodeReviewOrchestrator().reviewPullRequest('octocat', 'hello-world', 42, oraSpinner)
      ).rejects.toMatchObject({
        name: 'ReviewError',
        code: ErrorCodes.STRUCTURED_OUTPUT_FAILED
      } satisfies Partial<ReviewError>);
    });

    it('should surface unsuccessful SDK results', async () => {
      mockQueryMessages({ type: 'result', subtype: 'error_during_execution' });

      await expect(
        new CodeReviewOrchestrator().reviewPullRequest('octocat', 'hello-world', 42, oraSpinner)
      ).rejects.toThrow('Review Failed: error_during_execution');
    });
  });

  describe('Integration', () => {
    // These tests require actual API keys and should be skipped in CI
    it.skip('should review a real small PR', async () => {
      // TODO: Test with a real public PR
      // NOTE: Only run manually with valid API keys
    });
  });
  
});
