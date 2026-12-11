"use client";

import { useLayoutEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";

const KEY = "sf_splash_user";

/**
 * Full-screen logo splash: fades up/in, holds ~3s, fades out, then unmounts.
 * Shown once per sign-in (per browser tab session), not on every page load.
 */
export function Splash() {
  const { isLoaded, userId } = useAuth();
  const [show, setShow] = useState(false);

  useLayoutEffect(() => {
    if (!isLoaded) return;
    if (!userId) {
      // Signed out: forget, so the next login shows the splash again.
      sessionStorage.removeItem(KEY);
      return;
    }
    if (sessionStorage.getItem(KEY) !== userId) {
      sessionStorage.setItem(KEY, userId);
      // Reads sessionStorage, which only exists in the browser, so this can't be derived during render.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setShow(true);
    }
  }, [isLoaded, userId]);

  if (!show) return null;
  return (
    <div
      className="splash"
      aria-hidden="true"
      onAnimationEnd={(e) => {
        if (e.animationName === "splash-out") setShow(false);
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="splash-logo" src="/logo-white.png" alt="" width={210} height={90} />
    </div>
  );
}
