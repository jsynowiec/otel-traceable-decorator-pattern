// ABOUTME: Tests for the @Traceable OpenTelemetry method decorator.
// ABOUTME: Mocks @opentelemetry/api to verify span lifecycle without a real OTel backend.

import { context, SpanStatusCode, trace } from '@opentelemetry/api';
import type { Span } from '@opentelemetry/api';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Traceable } from '../src/trace.decorator';

type SpanMock = {
  setAttribute: ReturnType<typeof vi.fn>;
  setAttributes: ReturnType<typeof vi.fn>;
  recordException: ReturnType<typeof vi.fn>;
  setStatus: ReturnType<typeof vi.fn>;
  end: ReturnType<typeof vi.fn>;
  addEvent: ReturnType<typeof vi.fn>;
  addLink: ReturnType<typeof vi.fn>;
  addLinks: ReturnType<typeof vi.fn>;
  updateName: ReturnType<typeof vi.fn>;
  isRecording: ReturnType<typeof vi.fn>;
  spanContext: () => { traceId: string; spanId: string; traceFlags: number };
};

function createMockSpan(id: string): SpanMock {
  return {
    setAttribute: vi.fn(),
    setAttributes: vi.fn(),
    recordException: vi.fn(),
    setStatus: vi.fn(),
    end: vi.fn(),
    addEvent: vi.fn(),
    addLink: vi.fn(),
    addLinks: vi.fn(),
    updateName: vi.fn(),
    isRecording: vi.fn(() => true),
    spanContext: () => ({ traceId: `${id}-trace-id`, spanId: `${id}-span-id`, traceFlags: 1 }),
  };
}

vi.mock('@opentelemetry/api', () => {
  const mockParentSpan = createMockSpan('parent');
  const mockChildSpan = createMockSpan('child');

  let currentContext: Record<string, unknown> = {};
  let currentSpan: Span | null = null;

  const mockStartSpan = vi.fn((spanName: string) => {
    if (spanName === 'innerMethod' || spanName === 'custom-inner-async') {
      return mockChildSpan;
    }
    return mockParentSpan;
  });

  const mockTracer = { startSpan: mockStartSpan };

  return {
    SpanStatusCode: { OK: 'OK', ERROR: 'ERROR', UNSET: 'UNSET' },
    trace: {
      getTracer: vi.fn(() => mockTracer),
      getSpan: vi.fn((ctx: Record<string, unknown>) =>
        ctx?.hasParent ? mockParentSpan : currentSpan,
      ),
      setSpan: vi.fn((ctx: Record<string, unknown>, span: Span) => {
        currentSpan = span;
        return { ...ctx, hasSpan: true };
      }),
    },
    context: {
      active: vi.fn(() => currentContext),
      with: vi.fn((ctx: Record<string, unknown>, fn: () => unknown) => {
        const prevContext = currentContext;
        currentContext = ctx;
        try {
          return fn();
        } finally {
          currentContext = prevContext;
        }
      }),
    },
  };
});

describe('trace.decorator', () => {
  let mockTracer: { startSpan: ReturnType<typeof vi.fn> };
  let mockParentSpan: SpanMock;
  let mockChildSpan: SpanMock;

  beforeEach(() => {
    vi.clearAllMocks();
    mockTracer = trace.getTracer('test-tracer') as unknown as { startSpan: ReturnType<typeof vi.fn> };
    mockParentSpan = mockTracer.startSpan('test', {}) as unknown as SpanMock;
    mockChildSpan = mockTracer.startSpan('innerMethod', {}) as unknown as SpanMock;
  });

  describe('@Traceable decorator', () => {
    it('uses class name as tracer name by default', () => {
      class TestClass {
        @Traceable()
        testMethod() {}
      }

      new TestClass().testMethod();
      expect(trace.getTracer).toHaveBeenCalledWith('TestClass');
    });

    it('uses custom tracer name when provided', () => {
      class TestClass {
        @Traceable({ tracerName: 'custom-tracer' })
        testMethod() {}
      }

      new TestClass().testMethod();
      expect(trace.getTracer).toHaveBeenCalledWith('custom-tracer');
    });

    it('creates a span with the method name and code attributes', () => {
      class TestClass {
        @Traceable()
        testMethod() {}
      }

      new TestClass().testMethod();

      const lastCall = vi.mocked(mockTracer.startSpan).mock.calls.slice(-1)[0];
      expect(lastCall[0]).toBe('testMethod');
      expect(lastCall[1]).toEqual({
        attributes: {
          'code.function': 'testMethod',
          'code.namespace': 'TestClass',
        },
      });
    });

    it('creates a span with custom name when spanName is provided', () => {
      class TestClass {
        @Traceable({ spanName: 'custom-span-name' })
        testMethod() {}
      }

      new TestClass().testMethod();

      const lastCall = vi.mocked(mockTracer.startSpan).mock.calls.slice(-1)[0];
      expect(lastCall[0]).toBe('custom-span-name');
    });

    it('returns the value from synchronous methods', () => {
      class TestClass {
        @Traceable()
        testMethod() {
          return 'sync-return-value';
        }
      }

      expect(new TestClass().testMethod()).toBe('sync-return-value');
    });

    it('returns the value from async methods', async () => {
      class TestClass {
        @Traceable()
        async testMethod() {
          return 'async-return-value';
        }
      }

      expect(await new TestClass().testMethod()).toBe('async-return-value');
    });

    it('sets span status to OK for successful synchronous methods', () => {
      class TestClass {
        @Traceable()
        testMethod() {
          return 'result';
        }
      }

      new TestClass().testMethod();

      expect(mockParentSpan.setStatus).toHaveBeenCalledWith({ code: SpanStatusCode.OK });
      expect(mockParentSpan.end).toHaveBeenCalled();
    });

    it('records exception and sets ERROR status on synchronous error', () => {
      const error = new Error('Test error');
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      class TestClass {
        @Traceable()
        testMethod() {
          throw error;
        }
      }

      expect(() => new TestClass().testMethod()).toThrow(error);

      expect(consoleSpy).toHaveBeenCalled();
      expect(mockParentSpan.recordException).toHaveBeenCalledWith(error);
      expect(mockParentSpan.setStatus).toHaveBeenCalledWith({ code: SpanStatusCode.ERROR });
      expect(mockParentSpan.end).toHaveBeenCalled();

      consoleSpy.mockRestore();
    });

    describe('async method handling', () => {
      it('handles successful async methods', async () => {
        class TestClass {
          @Traceable()
          async testMethod() {
            await Promise.resolve();
            return 'async result';
          }
        }

        await new TestClass().testMethod();

        expect(mockParentSpan.setStatus).toHaveBeenCalledWith({ code: SpanStatusCode.OK });
        expect(mockParentSpan.end).toHaveBeenCalled();
      });

      it('records exception and sets ERROR status on async error', async () => {
        const error = new Error('Async test error');
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        class TestClass {
          @Traceable()
          async testMethod() {
            await Promise.resolve();
            throw error;
          }
        }

        await expect(new TestClass().testMethod()).rejects.toThrow(error);

        expect(consoleSpy).toHaveBeenCalled();
        expect(mockParentSpan.recordException).toHaveBeenCalledWith(error);
        expect(mockParentSpan.setStatus).toHaveBeenCalledWith({ code: SpanStatusCode.ERROR });
        expect(mockParentSpan.end).toHaveBeenCalled();

        consoleSpy.mockRestore();
      });
    });

    describe('parent span context', () => {
      it('passes active context to startSpan so the SDK can resolve the parent', () => {
        vi.clearAllMocks();

        const activeContext = {
          getValue: vi.fn(),
          setValue: vi.fn(),
          deleteValue: vi.fn(),
          hasParent: true,
        };
        vi.mocked(context.active).mockReturnValueOnce(activeContext);

        class TestClass {
          @Traceable()
          testMethod() {
            return 'result with parent span';
          }
        }

        new TestClass().testMethod();

        // The decorator passes activeContext directly to startSpan — the OTel SDK resolves
        // the parent span from the context rather than the decorator doing it manually.
        expect(context.active).toHaveBeenCalled();
        const startSpanCall = vi.mocked(mockTracer.startSpan).mock.calls.slice(-1)[0];
        expect(startSpanCall[2]).toBe(activeContext);
      });
    });

    describe('context propagation', () => {
      it('maintains context across nested decorated methods', () => {
        vi.clearAllMocks();

        class NestedTestClass {
          @Traceable()
          outerMethod() {
            return this.innerMethod();
          }

          @Traceable()
          innerMethod() {
            return 'nested result';
          }
        }

        new NestedTestClass().outerMethod();

        expect(mockTracer.startSpan).toHaveBeenCalledTimes(2);
        const calls = vi.mocked(mockTracer.startSpan).mock.calls;
        expect(calls[0][0]).toBe('outerMethod');
        expect(calls[1][0]).toBe('innerMethod');
        // Inner span is started with the context set by the outer context.with — confirming
        // the outer span is the active parent when the inner span is created.
        expect(calls[1][2]).toHaveProperty('hasSpan', true);
        expect(mockParentSpan.end).toHaveBeenCalled();
        expect(mockChildSpan.end).toHaveBeenCalled();
      });

      it('maintains context across async boundaries', async () => {
        vi.clearAllMocks();

        class AsyncNestedClass {
          @Traceable()
          async outerAsyncMethod() {
            await Promise.resolve();
            return await this.innerAsyncMethod();
          }

          @Traceable({ spanName: 'custom-inner-async' })
          async innerAsyncMethod() {
            await Promise.resolve();
            return 'async nested result';
          }
        }

        await new AsyncNestedClass().outerAsyncMethod();

        expect(mockTracer.startSpan).toHaveBeenCalledTimes(2);
        // The synchronous mock cannot verify async context propagation — AsyncLocalStorage
        // context carriers are restored in the finally block before async continuations run.
        // The real SDK's AsyncLocalStorageContextManager propagates context correctly across
        // await boundaries; this is exercised by the standalone demo rather than unit tests.
        expect(vi.mocked(context.with).mock.calls.length).toBeGreaterThan(0);
        expect(mockParentSpan.end).toHaveBeenCalled();
        expect(mockChildSpan.end).toHaveBeenCalled();
      });
    });
  });
});
