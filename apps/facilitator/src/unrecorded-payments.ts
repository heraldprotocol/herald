import { DurableObject } from "cloudflare:workers";
import { database } from "./database.ts";
import { insertPayment } from "./payments.ts";
import type { PaymentRow } from "./payments.ts";

const firstRetryMs = 10_000;
const longestRetryMs = 3_600_000;
const retryWindowHours = 24;
const retryWindowMs = retryWindowHours * 3_600_000;
const attemptsKey = "attempts";
const paymentPrefix = "payment:";

export class UnrecordedPayments extends DurableObject<Env> {
  async keep(payment: PaymentRow): Promise<void> {
    await this.ctx.storage.put(`${paymentPrefix}${payment.transactionHash}`, payment);
    if ((await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.put(attemptsKey, 0);
      await this.ctx.storage.setAlarm(Date.now() + firstRetryMs);
    }
  }

  override async alarm(): Promise<void> {
    const db = database(this.env.DB);
    const now = Date.now();
    const waiting = await this.ctx.storage.list<PaymentRow>({ prefix: paymentPrefix });
    for (const [key, payment] of waiting) {
      const recorded = await insertPayment(db, payment);
      if (recorded.isOk()) {
        await this.ctx.storage.delete(key);
      } else if (now - payment.settledAt.getTime() >= retryWindowMs) {
        console.error(
          `Payment ${payment.transactionHash} on chain ${payment.chainId} to Agent ${payment.agentId} settled but was not recorded within ${retryWindowHours} hours. The Facilitator stopped retrying it.`,
          recorded.error.message,
          recorded.error.cause,
        );
        await this.ctx.storage.delete(key);
      }
    }
    const left = await this.ctx.storage.list({ prefix: paymentPrefix, limit: 1 });
    if (left.size === 0) {
      await this.ctx.storage.delete(attemptsKey);
      return;
    }
    const attempts = ((await this.ctx.storage.get<number>(attemptsKey)) ?? 0) + 1;
    await this.ctx.storage.put(attemptsKey, attempts);
    await this.ctx.storage.setAlarm(now + Math.min(firstRetryMs * 2 ** attempts, longestRetryMs));
  }
}
