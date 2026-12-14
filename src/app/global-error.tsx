"use client";

import { useEffect } from "react";

/**
 * Last-resort boundary for failures in the root layout itself (where `error.tsx`
 * cannot render because the layout never mounted). It must render its own
 * <html>/<body>, and cannot rely on app CSS being loaded.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Fatal UI error:", error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          display: "flex",
          minHeight: "100vh",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "Formular, Arial, sans-serif",
          colorScheme: "light dark",
          background: "light-dark(#f8fafb, #10151d)",
          color: "light-dark(#17252e, #f8fafb)",
          margin: 0,
          padding: 24,
          boxSizing: "border-box",
        }}
      >
        <main style={{ maxWidth: 420, overflowWrap: "anywhere" }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: "0 0 8px" }}>
            The app failed to start
          </h1>
          {error.message && (
            <p style={{ fontSize: 14, opacity: 0.75, margin: "0 0 16px" }}>
              {error.message}
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              try {
                const url = new URL(window.location.href);
                url.searchParams.set("_cb", String(Date.now()));
                window.location.replace(url.toString());
              } catch {
                reset();
              }
            }}
            style={{
              cursor: "pointer",
              border: 0,
              borderRadius: 10,
              fontFamily: "inherit",
              padding: "9px 20px",
              fontSize: 14,
              fontWeight: 600,
              minHeight: 44,
              background: "light-dark(#006f68, #67e0d0)",
              color: "light-dark(white, black)",
            }}
          >
            Reload app
          </button>
        </main>
      </body>
    </html>
  );
}
