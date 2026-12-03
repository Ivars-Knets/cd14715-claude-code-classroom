
import { query } from '@anthropic-ai/claude-agent-sdk';
import ora from 'ora';
import { buildOrchestratorPrompt } from './prompts/index.js'
import { ReviewReport, ReviewReportSchema, ReviewReportJSONSchema } from './types/report-types.js';
import { codeQualityAnalyzer, testCoverageAnalyzer, refactoringSuggester } from './agents/index.js';
import { ErrorCodes, ReviewError, RateLimiter, withRateLimit, withRetry, withTimeout } from './utils/index.js';
import type { RateLimiterConfig } from './utils/rate-limiter.js';
import { mcpServersConfig } from './config/mcp.config.js';

/**
 * Orchestrator configuration options
 */
export interface OrchestratorOptions {
  rateLimits?: Partial<RateLimiterConfig>;
  maxRetries?: number;
  retryDelayMs?: number;
  estimatedTokens?: number;
  timeoutMs?: number;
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
  private readonly timeoutMs: number;

  constructor(options: OrchestratorOptions = {}) {
    this.rateLimiter = new RateLimiter(options.rateLimits);
    this.maxRetries = options.maxRetries ?? 3;
    this.retryDelayMs = options.retryDelayMs ?? 30000;
    this.estimatedTokens = options.estimatedTokens ?? 1000;
    this.timeoutMs = options.timeoutMs ?? 300000; //5 min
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
    return withTimeout(
      async (signal) => {
        return withRateLimit(
          this.rateLimiter,
          async () => {
            return await withRetry(
              async () => { 
                const abortController = new AbortController();
                signal.addEventListener('abort', () => abortController.abort(), { once: true });

                const startTime = Date.now();
                const elapsed = () => Date.now() - startTime;
                const elapsed_sec = () => `${((elapsed()) / 1000).toFixed(1)} s`;

                for await (const message of query({
                  prompt: buildOrchestratorPrompt(owner, repo, prNumber),
                  options: {
                    abortController,
                    mcpServers: {
                      ...mcpServersConfig,
                    },
                    allowedTools: ["Task", "mcp__github__*", "mcp__eslint__*"], // 'Task' for spawning subagents;
                    disallowedTools: ['Bash', 'WebSearch', 'WebFetch', 'Write'],
                    settingSources: ['project'],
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
                    permissionMode: 'dontAsk',
                    maxTurns: 15,
                  },
                })) {
                  if (!loadingSpinner.isSpinning) {
                    loadingSpinner.stop(); 
                    loadingSpinner.start(); 
                  }
                  loadingSpinner.text = `Orchestrator working ... [${elapsed_sec()}]`;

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
                      loadingSpinner.succeed(`Orchestrator job finished. [${elapsed_sec()}]`);                      
                      return {
                        ...result_schema.data,
                        metadata: {
                          ...result_schema.data.metadata,
                          analyzedAt: new Date().toISOString(),
                          duration: elapsed(),
                        }
                      };
                    } else {
                      loadingSpinner.fail(`Result schema failure. [${elapsed_sec()}]`);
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
              this.maxRetries, //withRetry() - maxRetries; maximum amount of retries available;
              this.retryDelayMs, //withRetry() - retryDelayMs; how long to delay before retry (will have a jitter value added);
              loadingSpinner //withRetry() - loadingSpinner; pass the spinner to fail it if run out of retries;
            ); 
          },
          this.estimatedTokens //withRateLimit() - estimatedTokens;
        )
      },
      this.timeoutMs, //withTimeout() - timeoutMs; will timeout after set number of milliseconds;
      "PR Review process has timed out.", //withTimeout() - errorMessage;
      loadingSpinner //withTimeout() - loadingSpinner; pass the spinner to fail it if the function times out;
    )
  }

}




