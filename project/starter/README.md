# Enterprise Multi-Agent Code Review Orchestrator

Build a production-ready multi-agent system that automates code review using the Claude Agent SDK.

## Project Overview

This system uses multiple specialized AI agents working together to provide comprehensive code reviews:

- **Main Orchestrator** - Coordinates the review process and aggregates results
- **Code Quality Analyzer** - Identifies code smells, anti-patterns, and best practice violations
- **Test Coverage Analyzer** - Evaluates test completeness and suggests missing test cases
- **Refactoring Suggester** - Recommends architectural improvements and refactoring opportunities


## Getting Setup

### Prerequisites

- Node.js 18+
- Anthropic API access (provided in Vocareum workspace) or [your own API key](https://console.anthropic.com/)
- [GitHub Personal Access Token](https://github.com/settings/tokens) (recommended - scopes: `repo`, `read:org`)

### Installation

**Local Setup:**

```bash
# Extracts zip-file contents

# Install dependencies
npm install

# Configure environment
cp .env.example .env
cp .env.test.example .env.test
```

### Configuration

**Edit `.env` with your settings:**
```bash
# Your Anthropic API key
ANTHROPIC_API_KEY=
# or Your AWS Bedrock keys
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_REGION=

# Model Configuration (REQUIRED)
ANTHROPIC_MODEL=claude-sonnet-5

# Project root (REQUIRED - update to your path)
PROJECT_ROOT=/absolute/path/to/project/starter

# GitHub Token (RECOMMENDED)
# GITHUB_TOKEN=ghp_your-token-here

# Logging level (optional)
LOG_LEVEL=info

# Integration test (optional)
RUN_INTEGRATION_TESTS=0
TEST_PR_OWNER=octocat
TEST_PR_REPO=Hello-World
TEST_PR_NUMBER=1
```

**Edit `.env.test` with your settings:**
```bash
# Your Anthropic API key
ANTHROPIC_API_KEY=
# or Your AWS Bedrock keys
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_REGION=
# Model Configuration (REQUIRED)
ANTHROPIC_MODEL=claude-sonnet-5
# GitHub Token (RECOMMENDED)
GITHUB_TOKEN=


# ----- INTEGRATION TEST -----
RUN_INTEGRATION_TESTS=1
TEST_PR_OWNER=octocat
TEST_PR_REPO=Hello-World
TEST_PR_NUMBER=1



# ----- LOGGING (OPTIONAL) -----
# Options: error, warn, info, debug
LOG_LEVEL=info
```

### Running

```bash
# Development mode
npm run dev -- <owner> <repo> <pr-number>

# Production build
npm run build
npm start <owner> <repo> <pr-number>

# Example
npm run dev -- facebook react 12345
```

### Testing

```bash
# Run all tests
npm test

# Run specific test
npm test -- orchestrator.test.ts

# Watch mode
npm test -- --watch
```

## Resources

- [Claude Agent SDK](https://github.com/anthropics/claude-agent-sdk)
- [Model Context Protocol](https://modelcontextprotocol.io/)
- [Anthropic API Docs](https://docs.anthropic.com/)
- [Zod Documentation](https://zod.dev/)

