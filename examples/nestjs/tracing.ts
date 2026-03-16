// ABOUTME: OTel SDK bootstrap for NestJS applications using the @Traceable decorator.
// ABOUTME: Must be imported at the top of main.ts before any NestJS module initializes.

import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { Resource } from '@opentelemetry/resources';

export const tracingSDK = new NodeSDK({
  resource: new Resource({
    'service.name': process.env.SERVICE_NAME ?? 'my-nestjs-service',
    'service.version': process.env.SERVICE_VERSION ?? '1.0.0',
  }),
  traceExporter: new OTLPTraceExporter({
    url: process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://localhost:4318/v1/traces',
  }),
  contextManager: new AsyncLocalStorageContextManager(),
});
