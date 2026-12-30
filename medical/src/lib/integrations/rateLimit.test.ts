import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkRateLimit, REQUESTS_PER_MINUTE, resetRateLimitForTests } from "./rateLimit.ts";

describe("checkRateLimit", () => {
  it("allows a burst under the limit and then blocks", async () => {
    resetRateLimitForTests();
    const caller = {
      uid: "11111111-1111-1111-1111-111111111111",
      clientId: "chatgpt-client",
      accessToken: "token",
    };
    for (let index = 0; index < REQUESTS_PER_MINUTE; index += 1) {
      assert.equal(await checkRateLimit(caller), "ok");
    }
    assert.equal(await checkRateLimit(caller), "limited");
  });
});
