// ABOUTME: Method decorator that automatically wraps execution in an OpenTelemetry span.
// ABOUTME: Handles span lifecycle, status, exception recording, and context propagation.

import { context, SpanStatusCode, trace } from '@opentelemetry/api';
import 'reflect-metadata';

export interface TraceableOptions {
  /** Tracer name; defaults to the class name. */
  tracerName?: string;
  /** Span name; defaults to the method name. */
  spanName?: string;
}

/**
 * Decorator that automatically handles span creation and lifecycle.
 *
 * Usage:
 * ```typescript
 * @Traceable()
 * async myMethod() { ... }
 *
 * @Traceable({ spanName: 'custom-span-name' })
 * async myMethod() { ... }
 * ```
 */
export function Traceable(options: TraceableOptions = {}) {
  return function (
    target: object,
    propertyKey: string,
    descriptor: PropertyDescriptor,
  ): PropertyDescriptor {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    const originalMethod = descriptor.value;

    const className = (target as { constructor: { name: string } }).constructor.name;
    const tracerName = options.tracerName ?? className;
    const methodName = propertyKey;
    const spanName = options.spanName ?? methodName;

    descriptor.value = function (this: unknown, ...args: unknown[]): unknown {
      const tracer = trace.getTracer(tracerName);
      const activeContext = context.active();
      const span = tracer.startSpan(
        spanName,
        {
          attributes: {
            'code.function': methodName,
            'code.namespace': className,
          },
        },
        activeContext,
      );

      const execInSpanContext = () => {
        try {
          // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
          const result = (originalMethod as (...a: unknown[]) => unknown).apply(this, args);

          if (result instanceof Promise) {
            return result
              .then((value) => {
                span.setStatus({ code: SpanStatusCode.OK });
                return value;
              })
              .catch((error: unknown) => {
                // Logs to console alongside telemetry; swap for your app logger if needed.
                console.error(`[${tracerName} -> ${spanName}]`, error);
                span.recordException(error instanceof Error ? error : String(error));
                span.setStatus({ code: SpanStatusCode.ERROR });
                throw error;
              })
              .finally(() => {
                span.end();
              });
          }

          span.setStatus({ code: SpanStatusCode.OK });
          span.end();
          return result;
        } catch (error) {
          // Logs to console alongside telemetry; swap for your app logger if needed.
          console.error(`[${tracerName} -> ${spanName}]`, error);
          span.recordException(error instanceof Error ? error : String(error));
          span.setStatus({ code: SpanStatusCode.ERROR });
          span.end();
          throw error;
        }
      };

      return context.with(
        trace.setSpan(activeContext, span),
        execInSpanContext,
      );
    };

    return descriptor;
  };
}
