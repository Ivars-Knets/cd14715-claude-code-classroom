
import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import {
    CodeQualityResultSchema,
    TestCoverageResultSchema,
    RefactoringSuggestionSchema,
    CodeQualityResultJSONSchema,
    TestCoverageResultJSONSchema,
    RefactoringSuggestionJSONSchema,
} from '../src/types/analysis-results';

const validCodeQualityResult = {
    file: 'src/example.ts',
    issues: [{
        line: 12,
        severity: 'high',
        category: 'security',
        description: 'Untrusted input is used.',
        suggestion: 'Validate the input before use.',
    }],
    overallScore: 80,
    summary: 'One issue found.',
};

const validTestCoverageResult = {
    file: 'src/example.ts',
    hasTests: true,
    testFiles: ['tests/example.test.ts'],
    untestedPaths: [{
        type: 'function',
        location: 'example()',
        priority: 'medium',
        reasoning: 'The function has no direct test.',
        suggestedTest: 'Add a test for example().',
    }],
    coverageEstimate: 75,
    summary: 'Most paths are covered.',
};

const validRefactoringSuggestion = {
    file: 'src/example.ts',
    suggestions: [{
        type: 'extract-function',
        location: 'example()',
        impact: 'low',
        description: 'Extract the repeated logic.',
        before: 'Repeated code',
        after: 'Shared helper',
        benefits: 'Reduces duplication.',
    }],
    summary: 'One refactoring opportunity.',
};

const resolveRootSchema = (schema: Record<string, unknown>) => {
    const ref = schema.$ref;
    if (typeof ref !== 'string') {
        return schema;
    }

    const definitionName = ref.split('/').pop();
    const definitions = schema.definitions as Record<string, unknown> | undefined;
    return definitions?.[definitionName ?? ''] as Record<string, unknown>;
};

describe("Zod Schemas", ()=>{
    it("valid data, doesn't throw", () => {
        expect(CodeQualityResultSchema.parse(validCodeQualityResult)).toEqual(validCodeQualityResult);
        expect(TestCoverageResultSchema.parse(validTestCoverageResult)).toEqual(validTestCoverageResult);
        expect(RefactoringSuggestionSchema.parse(validRefactoringSuggestion)).toEqual(validRefactoringSuggestion);
    });

    it("invalid data, does throw ZodError", () => {
        expect(() => CodeQualityResultSchema.parse({
            ...validCodeQualityResult,
            issues: [{ ...validCodeQualityResult.issues[0], severity: 'urgent' }],
        })).toThrowError(ZodError);
        expect(() => TestCoverageResultSchema.parse({
            ...validTestCoverageResult,
            hasTests: 'yes',
        })).toThrowError(ZodError);
        expect(() => RefactoringSuggestionSchema.parse({
            ...validRefactoringSuggestion,
            suggestions: [{ ...validRefactoringSuggestion.suggestions[0], type: 'rewrite' }],
        })).toThrowError(ZodError);
    });

    it("edge case - empty arrays", () => {
        expect(CodeQualityResultSchema.parse({
            ...validCodeQualityResult,
            issues: [],
        }).issues).toEqual([]);
        expect(TestCoverageResultSchema.parse({
            ...validTestCoverageResult,
            testFiles: [],
            untestedPaths: [],
        })).toMatchObject({ testFiles: [], untestedPaths: [] });
        expect(RefactoringSuggestionSchema.parse({
            ...validRefactoringSuggestion,
            suggestions: [],
        }).suggestions).toEqual([]);
    });

    it("edge case - boundary values", () => {
        for (const score of [0, 100]) {
            expect(CodeQualityResultSchema.parse({
                ...validCodeQualityResult,
                overallScore: score,
            }).overallScore).toBe(score);
            expect(TestCoverageResultSchema.parse({
                ...validTestCoverageResult,
                coverageEstimate: score,
            }).coverageEstimate).toBe(score);
        }

        for (const score of [-1, 101]) {
            expect(() => CodeQualityResultSchema.parse({
                ...validCodeQualityResult,
                overallScore: score,
            })).toThrow();
            expect(() => TestCoverageResultSchema.parse({
                ...validTestCoverageResult,
                coverageEstimate: score,
            })).toThrow();
        }
    });

    it("edge case - optional fields present vs absent", () => {
        expect(() => CodeQualityResultSchema.parse({
            file: validCodeQualityResult.file,
            issues: validCodeQualityResult.issues,
            overallScore: validCodeQualityResult.overallScore,
        })).toThrowError(ZodError);

        const withUnknownOptionalField = CodeQualityResultSchema.parse({
            ...validCodeQualityResult,
            metadata: 'ignored by the default Zod object behavior',
        });
        expect(withUnknownOptionalField).toEqual(validCodeQualityResult);
    });

    it("JSON schema - zodToJsonSchema() makes valid JSON", () => {
        for (const schema of [
            CodeQualityResultJSONSchema,
            TestCoverageResultJSONSchema,
            RefactoringSuggestionJSONSchema,
        ]) {
            expect(() => JSON.parse(JSON.stringify(schema))).not.toThrow();
            expect(resolveRootSchema(schema)).toMatchObject({ type: 'object' });
        }
    });

    it("JSON schema - required properties are marked", () => {
        const requiredProperties = [
            [CodeQualityResultJSONSchema, ['file', 'issues', 'overallScore', 'summary']],
            [TestCoverageResultJSONSchema, ['file', 'hasTests', 'testFiles', 'untestedPaths', 'coverageEstimate', 'summary']],
            [RefactoringSuggestionJSONSchema, ['file', 'suggestions', 'summary']],
        ] as const;

        for (const [schema, expected] of requiredProperties) {
            expect(resolveRootSchema(schema).required).toEqual(expected);
        }
    });
});