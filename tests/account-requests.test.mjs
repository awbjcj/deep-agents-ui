import assert from "node:assert/strict";
import test from "node:test";

test("cost requests preserve exact integer microdollars through the USD control", async () => {
  const { parseQuotaAmount, quotaAmountInput } =
    await import("../src/lib/account-requests.ts");
  const type = "cost_limit_increase";
  assert.equal(parseQuotaAmount(type, ".000001"), 1);
  assert.equal(parseQuotaAmount(type, "12.000025"), 12_000_025);
  assert.equal(
    parseQuotaAmount(type, "9007199254.740991"),
    Number.MAX_SAFE_INTEGER
  );
  assert.equal(
    quotaAmountInput(type, Number.MAX_SAFE_INTEGER),
    "9007199254.740991"
  );
  assert.equal(quotaAmountInput(type, 8001), "0.008001");
  for (const invalid of ["9007199254.740992", "1.0000001", "1e2", "-12"]) {
    assert.equal(Number.isNaN(parseQuotaAmount(type, invalid)), true);
  }
});

test("admin grants encode a provider and model as query parameters", async () => {
  const { apiRevokeUserModelGrant } = await import("../src/lib/auth.ts");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (path, options) => {
    const url = new URL(path, "https://example.test");
    assert.equal(url.pathname, "/api/admin/users/user-123/model-grants");
    assert.equal(url.searchParams.get("provider"), "gateway");
    assert.equal(url.searchParams.get("model"), "org/model");
    assert.equal(options.method, "DELETE");
    return new Response(null, { status: 204 });
  };
  try {
    await apiRevokeUserModelGrant("user-123", "gateway", "org/model");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("personal data export reads the attachment filename and sends the chosen history option", async () => {
  const { exportPersonalData } = await import("../src/lib/data-export.ts");
  const originalFetch = globalThis.fetch;
  const payload = {
    current_password: "test password",
    include_conversations: false,
  };
  globalThis.fetch = async (path, options) => {
    assert.equal(path, "/api/user/data-export");
    assert.equal(options.cache, "no-store");
    assert.deepEqual(JSON.parse(options.body), payload);
    return new Response("zip", {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition":
          'attachment; filename="vsda-account-export-2026-11-29.zip"',
      },
    });
  };
  try {
    const { filename, blob } = await exportPersonalData(payload);
    assert.equal(filename, "vsda-account-export-2026-11-29.zip");
    assert.equal(blob.type, "application/zip");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("transport retries preserve the request key and surface the pending request ID", async () => {
  const { createAccountRequest, AccountRequestError } =
    await import("../src/lib/account-requests.ts");
  const originalFetch = globalThis.fetch;
  const queries = [];
  globalThis.fetch = async (path, options) => {
    queries.push({ path, options });
    if (queries.length === 1) throw new TypeError("Connection interrupted");
    return Response.json(
      {
        detail: {
          code: "duplicate_pending",
          message: "A request is already pending.",
          request_id: "req-123",
        },
      },
      { status: 409 }
    );
  };
  try {
    const input = { type: "usage_reset", reason: "Finish a review" };
    await assert.rejects(createAccountRequest(input, "intent-123"), TypeError);
    await assert.rejects(createAccountRequest(input, "intent-123"), (error) => {
      return (
        error instanceof AccountRequestError && error.requestId === "req-123"
      );
    });
    for (const { path, options } of queries) {
      assert.equal(path, "/api/user/account-requests");
      assert.equal(options.headers["Idempotency-Key"], "intent-123");
      assert.deepEqual(JSON.parse(options.body), input);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a withdrawal conflict exposes the request's current status", async () => {
  const { withdrawAccountRequest } =
    await import("../src/lib/account-requests.ts");
  const originalFetch = globalThis.fetch;
  const row = {
    id: "req-123",
    type: "usage_reset",
    status: "fulfilled",
    reason: "Finish a review",
    requested_limit: null,
    created_at: "2026-11-23T15:00:00Z",
    updated_at: "2026-11-23T16:00:00Z",
    decided_at: "2026-11-23T16:00:00Z",
    decision_reason: null,
    result: { type: "usage_reset", cycle_end: null },
  };
  globalThis.fetch = async () =>
    Response.json(
      {
        detail: {
          code: "request_not_pending",
          message: "This request is already closed.",
          request_id: row.id,
          request: row,
        },
      },
      { status: 409 }
    );
  try {
    await assert.rejects(
      withdrawAccountRequest(row.id, "withdraw"),
      (error) => {
        assert.deepEqual(error.currentRequest, row);
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("email-change failures keep the server's error code", async () => {
  const { apiVerifyEmailChange, EmailChangeError } =
    await import("../src/lib/auth.ts");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    Response.json(
      {
        detail: {
          code: "email_change_expired",
          message: "The verification code has expired.",
        },
      },
      { status: 400 }
    );
  try {
    await assert.rejects(apiVerifyEmailChange("123456"), (error) => {
      assert.ok(error instanceof EmailChangeError);
      assert.equal(error.code, "email_change_expired");
      assert.equal(error.status, 400);
      assert.equal(error.message, "The verification code has expired.");
      return true;
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("request options follow the server's cap verdict, not raw pending counts", async () => {
  const { canOpenRequest, pendingCapReached } =
    await import("../src/lib/account-requests.ts");
  const option = {
    type: "scope_access",
    available: true,
    disabled_reason: null,
    pending_request_id: null,
    current_limit: null,
    cycle_end: null,
    pending_cap: 2,
  };
  // Stale pending rows for retired targets can exceed the cap while targets remain.
  const stale = { ...option, pending_count: 3 };
  assert.equal(pendingCapReached(stale), false);
  assert.equal(canOpenRequest(stale), true);
  const full = {
    ...option,
    available: false,
    disabled_reason: "A request is pending for every available target.",
    pending_count: 3,
  };
  assert.equal(pendingCapReached(full), true);
  assert.equal(canOpenRequest(full), true);
  const quota = {
    ...option,
    type: "token_limit_increase",
    available: false,
    pending_cap: null,
  };
  assert.equal(pendingCapReached(quota), false);
  assert.equal(canOpenRequest(quota), false);
});
