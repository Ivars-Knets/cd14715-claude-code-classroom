
import { query } from '@anthropic-ai/claude-agent-sdk';

import { buildOrchestratorPrompt } from './prompts'
import { ReviewReport, ReviewReportSchema, ReviewReportJSONSchema } from './types/report-types';
import { codeQualityAnalyzer, testCoverageAnalyzer, refactoringSuggester } from './agents';
import { ErrorCodes, ReviewError, RateLimiter, withRateLimit, withRetry } from './utils';
import type { RateLimiterConfig } from './utils/rate-limiter';
import { mcpServersConfig } from './config/mcp.config';
import ora from 'ora';

/**
 * Orchestrator configuration options
 */
export interface OrchestratorOptions {
  rateLimits?: Partial<RateLimiterConfig>;
  maxRetries?: number;
  retryDelayMs?: number;
  estimatedTokens?: number;
}

/**
 * Main Code Review Orchestrator.
 * Coordinates subagents to analyze pull requests and generate comprehensive reports.
 */
export class CodeReviewOrchestrator {
  public readonly rateLimiter: RateLimiter;
  private readonly maxRetries: number;
  private readonly retryDelayMs: number;
  private readonly estimatedTokens: number;

  constructor(options: OrchestratorOptions = {}) {
    this.rateLimiter = new RateLimiter(options.rateLimits);
    this.maxRetries = options.maxRetries ?? 3;
    this.retryDelayMs = options.retryDelayMs ?? 30000;
    this.estimatedTokens = options.estimatedTokens ?? 1000;    
  }

  getRateLimiterStatus() {
    return this.rateLimiter.getStatus();
  }

  /**
   * Review a pull request using parallel subagent analysis
   * @param owner - Repository owner
   * @param repo - Repository name
   * @param prNumber - Pull request number
   * @returns Complete review report
   */




  async reviewPullRequest(
    owner: string,
    repo: string,
    prNumber: number
  ): Promise<ReviewReport> {
    const loadingSpinner = ora("Launching Orchestrator ...").start();  
    return withRateLimit(
      this.rateLimiter,
      async () => {
        return await withRetry(
          async () => { 
            const startTime = Date.now();
            const elapsed = () => `${((Date.now() - startTime) / 1000).toFixed(1)} s`;

            for await (const message of query({
              prompt: buildOrchestratorPrompt(owner, repo, prNumber),
              options: {
                mcpServers: {
                  ...mcpServersConfig,
                },
                allowedTools: ["Task", "mcp__github__*", "mcp__eslint__*"], // 'Task' for spawning subagents;
                disallowedTools: ['Bash', 'WebSearch', 'WebFetch', 'Write', 'Read', 'Grep', 'Glob'],
                agents: {
                  "code-quality-analyzer": codeQualityAnalyzer(),
                  "test-coverage-analyzer": testCoverageAnalyzer(),
                  "refactoring-suggester": refactoringSuggester(),
                },
                model: process.env.ANTHROPIC_MODEL,
                outputFormat: {
                  type: "json_schema",
                  schema: ReviewReportJSONSchema,
                },
                maxTurns: 15,
              },
            })) {
              if (!loadingSpinner.isEnabled) {console.log('not enabled'); loadingSpinner.stop(); loadingSpinner.start(); }
              if (!loadingSpinner.isSpinning) {console.log('not spinning'); loadingSpinner.stop(); loadingSpinner.start(); }
              if (loadingSpinner.isSilent ) {console.log('is silent'); loadingSpinner.stop(); loadingSpinner.start(); }
              loadingSpinner.text = `Orchestrator working ... [${elapsed()}]`;

              // Check MCP server connection status on init
              if (message.type === "system" && message.subtype === "init") {
                loadingSpinner.text =  "Checking MCP servers ...";
                const servers = message.mcp_servers;
                servers.forEach(mcpServer => {
                  if (mcpServer.name === 'github' && mcpServer.status === 'failed') {
                    loadingSpinner.warn("GitHub MCP connection fail.");
                    throw new Error('Failed to connect to GitHub MCP server.');
                  }
                  if (mcpServer.name === 'eslint' && mcpServer.status === 'failed') {
                    loadingSpinner.warn("ESlint MCP connection fail.");
                    throw new Error('Failed to connect to ESlint MCP server.');
                  }
                });
                loadingSpinner.info("MCP server connections are successful.");
              } 
              
              if (message.type === "result" && message.subtype === "success" && message.structured_output) {
                const result_schema = ReviewReportSchema.safeParse(message.structured_output);
                if (result_schema.success) {
                  loadingSpinner.succeed(`Orchestrator job finished. [${elapsed()}]`);
                  return result_schema.data;
                } else {
                  loadingSpinner.fail(`Result schema failure. [${elapsed()}]`);
                  throw new ReviewError(
                    "Output data dose not match expected schema.", 
                    ErrorCodes.STRUCTURED_OUTPUT_FAILED, 
                    {result: result_schema}
                  );
                }
              } else if (message.type === "result") {
                loadingSpinner.fail(`Review Failed: ${message.subtype} `);
                throw new Error(`Review Failed: ${message.subtype} `);
              }

            }
  
            loadingSpinner.fail(`Failed to review GitHub pull request.`);
            throw new Error("Failed to review GitHub pull request.");
          },
          this.maxRetries,
          this.retryDelayMs,
          loadingSpinner //withRetry() - pass the spinner to fail it if run out of retries;
        ); 
      },
      this.estimatedTokens
    )
  }


}




