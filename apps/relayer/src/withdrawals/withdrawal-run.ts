import { DurableObject } from "cloudflare:workers";
import { z } from "zod";
import { advanceWithdrawal } from "./lifecycle.ts";

const wakeBody = z.object({ withdrawalId: z.string().min(1), at: z.number().int() });

const withdrawalKey = "withdrawal";

const databaseRetryMs = 10_000;

export class WithdrawalRun extends DurableObject<Env> {
  #queue: Promise<unknown> = Promise.resolve();

  override async fetch(request: Request): Promise<Response> {
    const { withdrawalId, at } = wakeBody.parse(await request.json());
    await this.ctx.storage.put(withdrawalKey, withdrawalId);
    await this.#wakeAt(at);
    return new Response(null, { status: 204 });
  }

  override async alarm(): Promise<void> {
    const step = this.#queue.then(() => this.#step());
    this.#queue = step.catch(() => undefined);
    await step;
  }

  async #step(): Promise<void> {
    const withdrawalId = await this.ctx.storage.get<string>(withdrawalKey);
    if (withdrawalId === undefined) {
      return;
    }
    const advanced = await advanceWithdrawal(this.env, withdrawalId, new Date());
    if (advanced.isErr()) {
      console.error(advanced.error.message, advanced.error.cause);
      await this.#wakeAt(Date.now() + databaseRetryMs);
      return;
    }
    if (advanced.value !== undefined) {
      await this.#wakeAt(advanced.value);
    }
  }

  async #wakeAt(at: number): Promise<void> {
    const scheduled = await this.ctx.storage.getAlarm();
    if (scheduled === null || at < scheduled) {
      await this.ctx.storage.setAlarm(at);
    }
  }
}
