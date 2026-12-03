import styles from "./fortuno-loading.module.css";

/** Shared page and panel loading state. The visible mark contains no wordmark. */
export function FortunoLoading({variant = "panel", label = "Carregando", className = ""}: {
  variant?: "page" | "panel" | "compact";
  label?: string;
  className?: string;
}) {
  return <div className={`${styles.loading} ${styles[variant]} ${className}`} role="status" aria-label={label} aria-live="polite" aria-busy="true">
    <span className={styles.mark} aria-hidden="true"><span className={styles.fill}/></span>
  </div>;
}
