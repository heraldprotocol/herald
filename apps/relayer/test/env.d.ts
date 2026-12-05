import type { D1Migration } from "cloudflare:test";

declare global {
  namespace Cloudflare {
    interface Env {
      TEST_MIGRATIONS: Array<D1Migration>;
      PRE_MULTIPLE_KEYS_DB: D1Database;
    }
  }
}
