"use client";

import { useEffect, useRef, useState } from "react";
import { Modal } from "@mantine/core";
import { AUDIT_CELEBRATION, type AuditCelebrationState } from "./audit-celebration";
import styles from "./audit-celebration-dialog.module.css";

const ENDPOINT = "/api/notifications/audit-celebration";
const receiptKey = (scope: string) => `fortuno:announcement:${AUDIT_CELEBRATION.id}:${scope}`;
function localReceipt(scope: string) {
  try { return localStorage.getItem(receiptKey(scope)); } catch { return null; }
}
function saveReceipt(scope: string, value: string) {
  try { localStorage.setItem(receiptKey(scope), value); } catch { /* The account receipt still persists. */ }
}
async function acknowledge(scope: string) {
  try {
    const response = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: AUDIT_CELEBRATION.id }), keepalive: true });
    if (response.ok) { saveReceipt(scope, "acknowledged"); return true; }
  } catch { /* Retry a pending dismissal on the next check or focus. */ }
  return false;
}

export function AuditCelebrationDialog({ enabled }: { enabled: boolean }) {
  const [notice, setNotice] = useState<AuditCelebrationState | null>(null);
  const dismissed = useRef(new Set<string>());
  useEffect(() => {
    if (!enabled) return;
    let active = true, busy = false, scope = "", offset = 0, done = false;
    let wake: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const serverNow = () => Date.now() + offset;
    async function check() {
      if (!active || busy || document.hidden) return;
      busy = true;
      try {
        if (scope && (dismissed.current.has(scope) || localReceipt(scope))) {
          setNotice(null);
          if (localReceipt(scope) !== "acknowledged") await acknowledge(scope);
          done = localReceipt(scope) === "acknowledged";
        }
        if (done) return;
        const sent = Date.now();
        const response = await fetch(ENDPOINT, { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const data = await response.json() as AuditCelebrationState;
        if (!active || data.id !== AUDIT_CELEBRATION.id) return;
        scope = data.scope;
        offset = Date.parse(data.now) - (sent + Date.now()) / 2;
        if (data.acknowledged) { saveReceipt(scope, "acknowledged"); done = true; setNotice(null); return; }
        if (localReceipt(scope) || dismissed.current.has(scope)) {
          setNotice(null);
          done = await acknowledge(scope);
          return;
        }
        const expired = serverNow() >= Date.parse(data.endsAt);
        setNotice(data.eligible && !expired ? data : null);
        if (expired) { done = true; return; }
        clearTimeout(wake);
        const boundary = serverNow() < Date.parse(data.startsAt) ? Date.parse(data.startsAt) : Date.parse(data.endsAt);
        if (boundary > serverNow()) wake = setTimeout(() => {
          if (serverNow() >= Date.parse(data.endsAt)) setNotice(null);
          else void check();
        }, Math.min(boundary - serverNow() + 10, 2_147_483_647));
      } catch { /* A temporary failure must not interrupt the current work. */ }
      finally { busy = false; }
    }
    void check();
    const interval = setInterval(() => {
      const now = serverNow();
      if (now >= Date.parse(AUDIT_CELEBRATION.endsAt)) setNotice(null);
      if ((now >= Date.parse(AUDIT_CELEBRATION.startsAt) && now < Date.parse(AUDIT_CELEBRATION.endsAt)) || (scope && localReceipt(scope) === "pending")) void check();
    }, 30_000);
    const visible = () => { if (!document.hidden) void check(); };
    const storage = (event: StorageEvent) => {
      if (scope && event.key === receiptKey(scope) && event.newValue) { dismissed.current.add(scope); setNotice(null); }
    };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("focus", visible);
    window.addEventListener("storage", storage);
    return () => { active = false; controller.abort(); clearTimeout(wake); clearInterval(interval); document.removeEventListener("visibilitychange", visible); window.removeEventListener("focus", visible); window.removeEventListener("storage", storage); };
  }, [enabled]);

  function close() {
    if (!notice) return;
    dismissed.current.add(notice.scope);
    saveReceipt(notice.scope, "pending");
    setNotice(null);
    void acknowledge(notice.scope);
  }

  return <Modal opened={enabled && Boolean(notice)} onClose={close} centered size={580} padding={0} radius={24} withCloseButton={false} closeOnClickOutside={false} closeOnEscape={false} zIndex={12000} aria-labelledby="audit-celebration-title" aria-describedby="audit-celebration-copy" styles={{ body: { padding: 0 } }}>
    <div className={styles.dialog}>
      <div className={styles.ribbon} />
      <header className={styles.header}><span>FORTUNO HUB</span><button type="button" className={styles.close} onClick={close} aria-label="Fechar aviso"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button></header>
      <div className={styles.main}>
        <div className={styles.art} aria-hidden="true"><div className={styles.confetti}><i /><i /><i /><i /><i /><i /></div>
          <svg viewBox="0 0 122 118" fill="none"><circle cx="59" cy="58" r="48" fill="var(--celebration-wash)" /><path d="M25 54 59 26l33 28" stroke="var(--celebration-blue)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /><path d="M32 53v40h53V53" fill="var(--celebration-paper)" stroke="var(--celebration-blue)" strokeWidth="3" strokeLinejoin="round" /><rect x="45" y="58" width="28" height="20" rx="3" fill="var(--celebration-wash)" stroke="var(--celebration-blue)" strokeWidth="2" /><path d="M39 81h40M59 79v5M48 87h22" stroke="var(--celebration-blue)" strokeWidth="2.5" strokeLinecap="round" /><circle cx="91" cy="87" r="19" fill="var(--celebration-green)" stroke="var(--celebration-paper)" strokeWidth="4" /><path d="m83 87 6 6 10-12" stroke="var(--celebration-paper)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /><path d="M22 17v10m-5-5h10M96 20v10m-5-5h10" stroke="var(--celebration-gold)" strokeWidth="2.5" strokeLinecap="round" /></svg>
        </div>
        <p className={styles.eyebrow}>Olha o quanto a gente já fez!</p>
        <h2 id="audit-celebration-title">Vamos lá, falta pouco!</h2>
        <p className={styles.copy} id="audit-celebration-copy">Pessoal, nosso prazo era curto e, mesmo assim, entregamos mais do que esperávamos. Isso é resultado do esforço de cada um. <strong>Vocês estão de parabéns!</strong></p>
        <div className={styles.deadline}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 11h18m-13 5 3 3 5-5" /></svg><div><p>Ganhamos mais um fôlego para os ajustes</p><strong>Estendemos o prazo para hoje, 28 de dezembro</strong></div></div>
        <p className={styles.cheer}>Agora vamos juntos fechar os últimos ajustes com aquele capricho! <strong>Com tudo finalizado ainda hoje, podemos aproveitar a tranquilidade do home office.</strong><br /><br />Falta pouco. Contem com a gente nessa reta final!</p>
      </div>
      <footer className={styles.footer}>Diretoria · Fortuno Gestão Financeira</footer>
    </div>
  </Modal>;
}
