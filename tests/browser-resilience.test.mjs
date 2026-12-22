import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { listenForBrowser } from "./browser-fixtures.mjs";

import {
  APP_BUILD_META_NAME,
  buildFreshnessUrl,
  extractBuildId,
  shouldReloadForBuild,
} from "../src/app/buildFreshness.ts";
import {
  freshAppUrlAfterAuth,
  loginUrlForConversation,
} from "../src/app/utils/navigationRecovery.ts";
import {
  clearStreamReconnectState,
  detachStream,
  isRunCancellation,
  readStreamRunId,
  streamRunStorageKey,
} from "../src/app/utils/threadRecovery.ts";
import { handlePopoverMenuKeyDown } from "../src/app/utils/popoverMenu.ts";
import { isThreadUnavailable } from "../src/app/hooks/useRecoverableThread.ts";
import { clearAuthUser, getAuthUser, saveAuthUser } from "../src/lib/auth.ts";
import { getConfig, saveAssistantId } from "../src/lib/config.ts";

test("browser fixtures release blocked ports before retrying on loopback", async () => {
  const blocked = [6000, 6665, 6666, 6667, 6668, 6669, 10080];
  const ports = [...blocked, 10081];
  const closed = [];
  const server = {
    listen(port, host, ready) {
      assert.equal(port, 0);
      assert.equal(host, "127.0.0.1");
      ready();
    },
    address: () => ({ port: ports[0] }),
    close(done) {
      closed.push(ports.shift());
      done();
    },
  };
  assert.equal(await listenForBrowser(server), "http://127.0.0.1:10081");
  assert.deepEqual(closed, blocked);
});

function futureToken() {
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })
  )
    .toString("base64url")
    .replace(/=/g, "");
  return `header.${payload}.signature`;
}

function withWindow(windowValue, run) {
  const previousWindow = globalThis.window;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: windowValue,
  });
  try {
    return run();
  } finally {
    if (previousWindow === undefined) {
      delete globalThis.window;
    } else {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: previousWindow,
      });
    }
  }
}

test("extracts the deployed build marker regardless of attribute order", () => {
  assert.equal(
    extractBuildId(`<meta name="${APP_BUILD_META_NAME}" content="build-2" />`),
    "build-2"
  );
  assert.equal(
    extractBuildId(
      `<meta content='build-3' data-extra='x' name='${APP_BUILD_META_NAME}'>`
    ),
    "build-3"
  );
});

test("freshness checks reload once for a newer build and stop loops", () => {
  assert.equal(shouldReloadForBuild("build-1", "build-2", null), true);
  assert.equal(shouldReloadForBuild("build-1", "build-2", "build-2"), false);
  assert.equal(shouldReloadForBuild("build-2", "build-2", null), false);
});

test("freshness probe URL bypasses HTTP caches without losing route state", () => {
  assert.equal(
    buildFreshnessUrl("https://agent.example/chat/?threadId=abc#latest", 1234),
    "https://agent.example/chat/?threadId=abc&_fresh=1234#latest"
  );
});

test("first login enters the app through a cache-busted full navigation", () => {
  assert.equal(
    freshAppUrlAfterAuth("https://agent.example/chat/login", 1234),
    "https://agent.example/chat/?_cb=1234"
  );
  assert.equal(
    freshAppUrlAfterAuth("http://localhost:3000/login?return=stale#form", 5678),
    "http://localhost:3000/?_cb=5678"
  );
});

test("sign-in preserves only conversation identity through a fresh navigation", () => {
  const login = loginUrlForConversation(
    "https://agent.example/chat/?threadId=saved&assistantId=agent&sidebar=1&redirect=https://other.example"
  );
  assert.equal(login, "/login?threadId=saved&assistantId=agent");
  assert.equal(
    freshAppUrlAfterAuth(`https://agent.example/chat${login}`, 123),
    "https://agent.example/chat/?threadId=saved&assistantId=agent&_cb=123"
  );
  assert.equal(
    loginUrlForConversation("https://agent.example/chat/"),
    "/login"
  );
});

test("every successful authentication path leaves the stale login shell", async () => {
  const source = await readFile(
    new URL("../src/app/login/page.tsx", import.meta.url),
    "utf8"
  );

  assert.equal(source.match(/enterFreshAppAfterAuth\(\);/g)?.length, 2);
  assert.doesNotMatch(source, /router\.push\("\/"\)/);
});

test("successful login and config writes survive blocked localStorage", () => {
  const blockedStorage = {
    getItem() {
      throw new Error("storage blocked");
    },
    setItem() {
      throw new Error("storage blocked");
    },
    removeItem() {
      throw new Error("storage blocked");
    },
  };

  withWindow(
    {
      localStorage: blockedStorage,
      dispatchEvent() {},
    },
    () => {
      const user = {
        user_id: "user-1",
        username: "first.login",
        role: "user",
        access_token: futureToken(),
      };

      assert.doesNotThrow(() => saveAuthUser(user));
      assert.deepEqual(getAuthUser(), user);

      process.env.NEXT_PUBLIC_DEPLOYMENT_URL = "https://agent.example";
      assert.doesNotThrow(() => saveAssistantId("VSDA Deep Agent"));
      assert.equal(getConfig()?.assistantId, "VSDA Deep Agent");

      assert.doesNotThrow(() => clearAuthUser());
      assert.equal(getAuthUser(), null);
    }
  );
});

test("thread recovery removes stale reconnect metadata even when storage fails", () => {
  const removed = [];
  const storage = {
    removeItem(key) {
      removed.push(key);
    },
  };
  assert.equal(clearStreamReconnectState("thread-1", storage), true);
  assert.deepEqual(removed, [streamRunStorageKey("thread-1")]);

  assert.equal(
    clearStreamReconnectState("thread-2", {
      removeItem() {
        throw new Error("storage blocked");
      },
    }),
    false
  );
});

test("Stop can fall back to server discovery when reconnect storage is blocked", () => {
  assert.equal(
    readStreamRunId("thread", {
      getItem: () => {
        throw new Error("storage blocked");
      },
    }),
    null
  );
  assert.equal(
    readStreamRunId("thread", {
      getItem: (key) => (key === "lg:stream:thread" ? "active-run" : null),
    }),
    "active-run"
  );
});

test("reconciling the stream view never cancels the recorded server run", async () => {
  const items = new Map([["lg:stream:thread", "live-run"]]);
  const sessionStorage = {
    getItem: (key) => items.get(key) ?? null,
    removeItem: (key) => items.delete(key),
  };
  const cancelled = [];
  // Mirrors the SDK: stop() cancels whatever run the reconnect key records.
  const sdkStop = async () => {
    const runId = sessionStorage.getItem("lg:stream:thread");
    if (runId) cancelled.push(runId);
    sessionStorage.removeItem("lg:stream:thread");
  };
  await withWindow({ sessionStorage }, () => detachStream("thread", sdkStop));
  assert.deepEqual(cancelled, []);
  assert.equal(items.size, 0);
});

test("requested run stops are not treated as conversation failures", () => {
  const named = (name) => Object.assign(new Error("stopped"), { name });
  assert.equal(isRunCancellation(named("UserInterrupt")), true);
  assert.equal(isRunCancellation(named("UserRollback")), true);
  assert.equal(isRunCancellation(named("StreamError")), false);
  assert.equal(isRunCancellation(new TypeError("Failed to fetch")), false);
  assert.equal(isRunCancellation({ name: "UserInterrupt" }), false);
});

test("popover menu keyboard navigation wraps cleanly and guards empty menus", () => {
  const focused = [];
  const makeItem = (name) => ({
    name,
    getClientRects: () => [{ width: 100, height: 32 }],
    focus: () => focused.push(name),
  });
  const items = [makeItem("first"), makeItem("second"), makeItem("third")];
  const menu = {
    querySelectorAll: () => items,
  };
  const previousDocument = globalThis.document;
  try {
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: { activeElement: menu },
    });
    let prevented = 0;
    let closed = 0;
    const key = (k, target = menu) =>
      handlePopoverMenuKeyDown(
        {
          key: k,
          currentTarget: target,
          preventDefault: () => {
            prevented += 1;
          },
        },
        () => {
          closed += 1;
        }
      );

    // ArrowUp from the menu container jumps directly to the last item.
    key("ArrowUp");
    assert.deepEqual(focused, ["third"]);
    // ArrowDown from the container jumps to the first item.
    key("ArrowDown");
    assert.deepEqual(focused, ["third", "first"]);
    assert.equal(prevented, 2);

    // Empty menu must not throw or preventDefault.
    key("ArrowDown", { querySelectorAll: () => [] });
    assert.equal(prevented, 2);

    key("Tab");
    assert.equal(closed, 1);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else
      Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: previousDocument,
      });
  }
});

test("thread unavailability confirms 403/404 against the thread search API", async () => {
  const makeClient = (result) => ({
    threads: {
      search: async () => result,
    },
  });
  assert.equal(
    await isThreadUnavailable(makeClient([]), "gone", { status: 404 }),
    true
  );
  assert.equal(
    await isThreadUnavailable(makeClient([{ thread_id: "alive" }]), "alive", {
      status: 404,
    }),
    false
  );
  assert.equal(
    await isThreadUnavailable(makeClient([]), "t1", { status: 500 }),
    false
  );
});
