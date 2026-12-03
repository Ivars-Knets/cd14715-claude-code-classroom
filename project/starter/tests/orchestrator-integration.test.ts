import * as dotenv from 'dotenv';
import { describe, expect, it, vi } from 'vitest';
import { CodeReviewOrchestrator } from '../src/orchestrator.js';


dotenv.config({ path: `.env.${process.env.NODE_ENV}` });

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

const enabled = 
  process.env.ANTHROPIC_API_KEY !== undefined
  && process.env.GITHUB_TOKEN !== undefined
  && process.env.RUN_INTEGRATION_TESTS === '1';
  
describe('Integration', () => {
  it.skipIf(!enabled)('reviews a real small PR', async () => {
    const owner = process.env.TEST_PR_OWNER;
    const repo = process.env.TEST_PR_REPO;
    const number = Number(process.env.TEST_PR_NUMBER);

    if (!owner || !repo || !Number.isInteger(number) || number <= 0) {
      throw new Error('Set TEST_PR_OWNER, TEST_PR_REPO, and TEST_PR_NUMBER.');
    }

    const report = await new CodeReviewOrchestrator().reviewPullRequest(owner, repo, number);

    expect(report.pullRequest).toMatchObject({ owner, repo, number });
    expect(report.fileReviews).toBeInstanceOf(Array);
    expect(report.summary.totalFiles).toBeGreaterThan(0);

  }, 180000);
});