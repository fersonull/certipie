"use client";

import { useEffect } from "react";

/** Where Microsoft sends the sign-in window back to. It hands the result to the editor and closes itself. */
export default function Page() {
  useEffect(() => {
    if (!window.opener) return;
    const params = new URLSearchParams(location.search);
    window.opener.postMessage({ certipie: "microsoft", code: params.get("code"), state: params.get("state"), error: params.get("error_description") ?? params.get("error") }, location.origin);
    window.close();
  }, []);
  return <p style={{ padding: 24, fontFamily: "system-ui, sans-serif" }}>Finishing sign-in. You can close this window.</p>;
}
