
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    ErrorCodes,
    RateLimiter,
    ReviewError,
    withRetry,
    withTimeout,
} from '../src/utils/index.js';

describe("Utilities", ()=>{

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    describe("RateLimiter", ()=>{
        it("blocks or delays a request once the limit is reached", async () => {
            vi.useFakeTimers();
            const rateLimiter = new RateLimiter({
                maxRequestsPerMinute: 1,
                maxTokensPerMinute: 10,
                maxConcurrent: 2,
            });

            await rateLimiter.acquire(5);
            let secondRequestAcquired = false;
            const secondRequest = rateLimiter.acquire(5).then(() => {
                secondRequestAcquired = true;
            });

            await vi.advanceTimersByTimeAsync(5_000);
            expect(secondRequestAcquired).toBe(false);
            expect(rateLimiter.getStatus().activeRequests).toBe(1);

            await vi.advanceTimersByTimeAsync(55_100);
            await secondRequest;

            expect(secondRequestAcquired).toBe(true);
            expect(rateLimiter.getStatus()).toMatchObject({
                activeRequests: 2,
                requestsInWindow: 1,
                tokensInWindow: 5,
            });

            rateLimiter.release();
            rateLimiter.release();
        });
    });

    describe("withTimeout", ()=>{
        it("clears the timeout when the work completes first", async () => {
            vi.useFakeTimers();

            await expect(withTimeout(async () => 'done', 100)).resolves.toBe('done');
            expect(vi.getTimerCount()).toBe(0);
        });

        it("rejects when the work is slower than the limit", async () => {
            vi.useFakeTimers();
            let wasAborted = false;
            const operation = withTimeout(
                (signal) => new Promise<never>((_, reject) => {
                    signal.addEventListener('abort', () => {
                        wasAborted = true;
                        reject(new Error('operation aborted'));
                    });
                }),
                100,
            );
            const rejection = expect(operation).rejects.toMatchObject({
                code: ErrorCodes.AGENT_TIMEOUT,
                metadata: { timeoutMs: 100 },
            } satisfies Partial<ReviewError>);

            await vi.advanceTimersByTimeAsync(100);

            await rejection;
            expect(wasAborted).toBe(true);
            expect(vi.getTimerCount()).toBe(0);
        });
    });

    describe("withRetry", ()=>{
        it("succeeds after one failure", async () => {
            vi.useFakeTimers();
            vi.spyOn(Math, 'random').mockReturnValue(0);
            const operation = vi.fn()
                .mockRejectedValueOnce(new Error('temporary failure'))
                .mockResolvedValue('success');

            const result = withRetry(operation, 2, 1_000);
            await vi.advanceTimersByTimeAsync(1_000);

            await expect(result).resolves.toBe('success');
            expect(operation).toHaveBeenCalledTimes(2);
        });

        it("gives up after maximum amount of attempts", async () => {
            vi.useFakeTimers();
            vi.spyOn(Math, 'random').mockReturnValue(0);
            const operation = vi.fn().mockRejectedValue(new Error('persistent failure'));

            const result = withRetry(operation, 3, 1_000);
            const rejection = expect(result).rejects.toMatchObject({
                code: ErrorCodes.RETRY_EXHAUSTED,
                metadata: { maxRetries: 3 },
            } satisfies Partial<ReviewError>);
            await vi.runAllTimersAsync();

            await rejection;
            expect(operation).toHaveBeenCalledTimes(3);
        });
    });

});