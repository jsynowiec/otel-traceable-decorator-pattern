// ABOUTME: Runnable standalone demo of the @Traceable decorator pattern.
// ABOUTME: Outputs span data to the console using the OTel console exporter.

// OTel SDK must be configured before any instrumented code runs.
import { NodeTracerProvider, ConsoleSpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-node';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { context, trace } from '@opentelemetry/api';

const provider = new NodeTracerProvider({
  spanProcessors: [new SimpleSpanProcessor(new ConsoleSpanExporter())],
});
provider.register({
  contextManager: new AsyncLocalStorageContextManager(),
});

import { Traceable } from './trace.decorator';

// --- Domain model: a simplified "order" service stack ---

class InventoryService {
  @Traceable()
  async checkStock(itemId: string): Promise<number> {
    const span = trace.getSpan(context.active());
    span?.setAttribute('inventory.item_id', itemId);
    await new Promise(r => setTimeout(r, 10));
    // Return 0 for the reserved "out-of-stock" item ID used in the error demo.
    const stock = itemId === 'item-out-of-stock' ? 0 : 42;
    span?.setAttribute('inventory.stock', stock);
    return stock;
  }
}

class PaymentService {
  @Traceable({ spanName: 'process-payment' })
  async charge(amount: number, currency: string): Promise<string> {
    const span = trace.getSpan(context.active());
    span?.setAttributes({ 'payment.amount': amount, 'payment.currency': currency });
    await new Promise(r => setTimeout(r, 20));
    return 'txn-abc-123';
  }
}

class OrderService {
  private inventory = new InventoryService();
  private payment = new PaymentService();

  @Traceable()
  async placeOrder(itemId: string, amount: number): Promise<string> {
    const span = trace.getSpan(context.active());
    span?.setAttribute('order.item_id', itemId);

    const stock = await this.inventory.checkStock(itemId);
    if (stock === 0) throw new Error('Out of stock');

    const txnId = await this.payment.charge(amount, 'USD');
    span?.setAttribute('order.transaction_id', txnId);
    return txnId;
  }
}

// --- Run the demo ---

(async () => {
  const orderService = new OrderService();

  console.log('\n=== Placing a successful order ===\n');
  const txnId = await orderService.placeOrder('item-42', 99.99);
  console.log(`\nOrder placed, txn: ${txnId}`);

  console.log('\n=== Placing a failed order (out of stock) ===\n');
  try {
    await orderService.placeOrder('item-out-of-stock', 9.99);
  } catch (err) {
    console.log(`\nOrder failed as expected: ${(err as Error).message}`);
  }

  await provider.forceFlush();
  await provider.shutdown();
})();
