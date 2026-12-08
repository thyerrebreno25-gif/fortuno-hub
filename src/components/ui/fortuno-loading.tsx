"use client";

import {Portal} from "@mantine/core";
import {createContext, useContext, useEffect, useRef, useState, type ReactNode} from "react";
import styles from "./fortuno-loading.module.css";

const LoadingScope = createContext(false);
export function FortunoLoadingScope({children}: {children: ReactNode}) {
  return <LoadingScope.Provider value={true}>{children}</LoadingScope.Provider>;
}
export function FortunoLoadingViewport() {
  return <div id="fortuno-loading-viewport" className={styles.viewport} aria-hidden="true"/>;
}

/** Page indicators share a viewport anchor; dialogs and compact controls keep their own area. */
export function FortunoLoading({variant = "panel", label = "Carregando", className = "", withinPanel = false}: {
  variant?: "page" | "panel" | "compact";
  label?: string;
  className?: string;
  withinPanel?: boolean;
}) {
  const inHub = useContext(LoadingScope);
  const local = withinPanel || variant === "compact";
  const owner = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (local || !owner.current) return;
    // Hidden tab panels must not publish an indicator into the shared viewport.
    const observer = new ResizeObserver(([entry]) => setVisible(entry.contentRect.width > 0 && entry.contentRect.height > 0));
    observer.observe(owner.current);
    return () => observer.disconnect();
  }, [local]);
  const fullscreen = typeof document !== "undefined" && document.fullscreenElement instanceof HTMLElement ? document.fullscreenElement : null;
  const mark = <span data-loading-mark data-loading-variant={variant} className={styles.mark} aria-hidden="true"><span className={styles.fill}/></span>;
  return <div ref={owner} className={`${styles.loading} ${styles[variant]} ${className}`} role="status" aria-label={label} aria-live="polite" aria-busy="true" data-loading-placement={local ? "panel" : "viewport"}>
    {local ? mark : visible && <Portal target={fullscreen || (inHub ? "#fortuno-loading-viewport" : undefined)}><div className={fullscreen || !inHub ? styles.standalone : styles.indicator}>{mark}</div></Portal>}
  </div>;
}
