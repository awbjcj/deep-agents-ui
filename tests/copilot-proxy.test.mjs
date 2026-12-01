import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CopilotQuotaMeter } from "../src/app/components/CopilotQuotaMeter.tsx";
import * as copilot from "../src/lib/copilot-proxy.ts";

const account = {
  available: true,
  connected: true,
  use_personal_credit: true,
  github_login: "octocat",
  enterprise_domain: "aptv.ghe.com",
  copilot_plan: "enterprise",
  status: "active",
  last_error: null,
  connected_at: "2026-11-29T12:00:00Z",
  last_used_at: null,
};

test("personal Copilot schemas project only non-secret response fields", () => {
  const parsed = copilot.personalCopilotAccountSchema.parse({
    ...account,
    api_key: "cpa_u_never-render-this",
    encrypted_api_key: "ciphertext",
  });
  assert.deepEqual(parsed, account);
  assert.equal(JSON.stringify(parsed).includes("cpa_u_"), false);

  const admin = copilot.personalCopilotAdminSchema.parse({
    enabled: true,
    admin_key_configured: true,
    configured: true,
    enterprise_domain: "aptv.ghe.com",
    oauth_app: "default",
    encryption_ready: true,
    users: [],
    next_offset: null,
    admin_key: "hidden",
  });
  assert.equal("admin_key" in admin, false);
});

test("device auth poll uses a stable discriminated contract", () => {
  assert.deepEqual(
    copilot.deviceAuthPollSchema.parse({
      status: "pending",
      interval: 5,
    }),
    { status: "pending", interval: 5 }
  );
  assert.equal(
    copilot.deviceAuthPollSchema.safeParse({
      status: "completed",
      account: { ...account, status: undefined },
    }).success,
    true
  );
  assert.equal(
    copilot.deviceAuthPollSchema.safeParse({ status: "pending" }).success,
    false
  );
});

test("client helpers encode flow and user ids and normalize structured errors", async () => {
  const previousFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), ...options });
    if (String(url).includes("auth/a%2Fb/poll")) {
      return new Response(JSON.stringify({ status: "pending", interval: 7 }), {
        status: 200,
      });
    }
    if (String(url).includes("users/u%2F1")) {
      return new Response(JSON.stringify({ revoked: true }), { status: 200 });
    }
    return new Response(
      JSON.stringify({
        detail: {
          code: "github_login_already_linked",
          message: "This GitHub Enterprise account is already linked.",
        },
      }),
      { status: 409 }
    );
  };
  try {
    assert.deepEqual(await copilot.pollPersonalCopilotAuth("a/b"), {
      status: "pending",
      interval: 7,
    });
    assert.equal(await copilot.revokePersonalCopilotUser("u/1"), true);
    await assert.rejects(
      copilot.startPersonalCopilotAuth(),
      (error) =>
        error instanceof copilot.CopilotProxyApiError &&
        error.status === 409 &&
        error.code === "github_login_already_linked" &&
        /already linked/.test(error.message)
    );
    assert.equal(requests[0].url, "/api/user/copilot-proxy/auth/a%2Fb/poll");
    assert.equal(requests[1].url, "/api/admin/copilot-proxy/users/u%2F1");
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("personal quota adapts to the shared account meter without org usage", () => {
  const meter = copilot.personalQuotaForMeter({
    entitlement: 300,
    remaining: 258,
    percent_remaining: 86,
    unlimited: false,
    reset_date: "2026-12-01T00:00:00Z",
    overage_permitted: false,
    plan: "enterprise",
  });
  assert.equal(meter.used_requests, 42);
  assert.equal(meter.remaining_percentage, 86);
  assert.equal(meter.exhausted, false);
});

test("fractional and overage personal quota readings parse and stay usable", () => {
  const reading = (remaining, overage) =>
    copilot.personalQuotaForMeter(
      copilot.personalCopilotQuotaSchema.parse({
        entitlement: 300,
        remaining,
        percent_remaining: 0,
        unlimited: false,
        reset_date: null,
        overage_permitted: overage,
        plan: "enterprise",
      })
    );
  assert.equal(reading(12.5, false).used_requests, 287.5);
  const overage = reading(-2.5, true);
  assert.equal(overage.used_requests, 302.5);
  assert.equal(overage.exhausted, false);
  assert.equal(reading(0, false).exhausted, true);
});

test("missing personal quota readings remain unknown instead of exhausted", () => {
  const sparse = copilot.personalCopilotQuotaSchema.parse({
    entitlement: null,
    remaining: null,
    percent_remaining: null,
    unlimited: false,
    reset_date: null,
    overage_permitted: null,
    plan: "enterprise",
  });
  const meter = copilot.personalQuotaForMeter(sparse);
  assert.equal(meter.entitlement_requests, null);
  assert.equal(meter.used_requests, null);
  assert.equal(meter.remaining_percentage, null);
  assert.equal(meter.exhausted, false);

  const markup = renderToStaticMarkup(
    React.createElement(CopilotQuotaMeter, {
      quota: meter,
      available: true,
      loading: false,
      error: "",
      onRefresh() {},
    })
  );
  assert.match(markup, /Usage reading unavailable/);
  assert.match(markup, /Usage count unavailable/);
  assert.doesNotMatch(markup, /0\.0% remaining|role="progressbar"/);
});

test("unlimited personal quota remains explicit without numeric readings", () => {
  const meter = copilot.personalQuotaForMeter({
    entitlement: null,
    remaining: null,
    percent_remaining: null,
    unlimited: true,
    reset_date: null,
    overage_permitted: null,
    plan: "enterprise",
  });
  const markup = renderToStaticMarkup(
    React.createElement(CopilotQuotaMeter, {
      quota: meter,
      available: true,
      loading: false,
      error: "",
      onRefresh() {},
    })
  );
  assert.match(markup, />Unlimited</);
  assert.doesNotMatch(markup, /Usage reading unavailable|role="progressbar"/);
});
