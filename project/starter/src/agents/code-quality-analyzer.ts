import "dotenv/config";
import { AgentDefinition } from "@anthropic-ai/claude-agent-sdk";
import { CODE_QUALITY_ANALYZER_PROMPT } from "../prompts";
import { CodeQualityResultJSONSchema } from "../types";

type ModelType = "sonnet" | "haiku" | "opus";
interface AgentFactoryOptions {
  modelOverride?: ModelType;
}

export function codeQualityAnalyzer(options: AgentFactoryOptions = {}): AgentDefinition {
  return {
    description: "Analysis specialist that analyzes code for security vulnerabilities, performance issues, and maintainability concerns.",
    prompt: CODE_QUALITY_ANALYZER_PROMPT,
    model: options.modelOverride || "inherit",
    tools: ['Skill', 'ReportFindings', "mcp__github__*", "mcp__eslint__*"],
    skills: ['javascript-best-practices'],
  };
};