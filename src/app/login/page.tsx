"use client";

import Image from "next/image";
import { FortunoWordmark } from "@/components/fortuno-brand";
import Link from "next/link";
/* eslint-disable react-hooks/set-state-in-effect */
import {PROFILE_HINT_KEY,REMEMBER_HINT_KEY,parseLoginHint,loginDay,type LoginProfileHint} from "@/modules/profile/remembered-login";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import styles from "./login.module.css";

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(()=>{if(new URLSearchParams(window.location.search).get("inactive")==="1")setErrorMessage("Seu acesso ao Fortuno Hub está inativo. Procure um administrador.");},[]);
  const [recognized,setRecognized]=useState(false);
  const [hint,setHint]=useState<LoginProfileHint|null>(null),[hintSelected,setHintSelected]=useState(false);
  useEffect(()=>{const controller=new AbortController();let allowed=true;try{allowed=localStorage.getItem(REMEMBER_HINT_KEY)!=="false";setRemember(allowed);if(allowed)setHint(parseLoginHint(localStorage.getItem(PROFILE_HINT_KEY)));}catch{}if(allowed)void fetch("/api/auth/mfa/daily?profile=1",{cache:"no-store",signal:controller.signal}).then(async response=>response.ok?response.json():null).then(body=>{if(!controller.signal.aborted&&body?.profile){setHint({...body.profile,name:body.profile.name||body.profile.email,day:loginDay()});setRecognized(true);}}).catch(()=>{});return()=>controller.abort();},[]);
  async function selectProfile(){if(!hint||loading)return;setEmail(hint.email);if(!recognized){setHintSelected(true);return;}setLoading(true);setErrorMessage("");try{const response=await fetch("/api/auth/mfa/daily",{cache:"no-store"});if(response.ok){router.replace("/inicio");router.refresh();return;}if(response.status===403){router.replace("/mfa");return;}setRecognized(false);setHintSelected(true);}catch{setErrorMessage("Não foi possível validar o dispositivo. Tente novamente.");}finally{setLoading(false);}}
  function otherAccount(){setRecognized(false);setHint(null);setHintSelected(false);setEmail("");setPassword("");try{localStorage.removeItem(PROFILE_HINT_KEY);}catch{}}
  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setErrorMessage("");
    setLoading(true);
    try{localStorage.setItem(REMEMBER_HINT_KEY,String(remember));if(!remember)localStorage.removeItem(PROFILE_HINT_KEY);}catch{}

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      setLoading(false);
      setErrorMessage(
        error.message === "Invalid login credentials"
          ? "E-mail ou senha incorretos."
          : error.message,
      );
      return;
    }

    const trusted=await fetch("/api/auth/mfa/daily",{cache:"no-store"}).catch(()=>null);
    router.replace(trusted?.ok?"/inicio":"/mfa");
    router.refresh();
  }

  return (
    <main className={styles.page}>
      <section className={styles.brandPanel}>
        <div className={styles.backgroundGrid} />
        <div className={styles.backgroundGlow} />
        <div className={styles.decorativeCircles} />

        <div className={styles.brandContent}>
          <div className={styles.fortunoBrand}><FortunoWordmark className={styles.brandWordmark}/></div>


          <div className={styles.securityStatus}>
            <div className={styles.shieldIcon}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M12 2.5 20 5.8v5.4c0 5.1-3.2 8.7-8 10.3-4.8-1.6-8-5.2-8-10.3V5.8L12 2.5Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />

                <path
                  d="m8.5 12 2.2 2.2 4.8-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <span>Ambiente seguro e monitorado</span>
          </div>
        </div>
      </section>

      <section className={styles.loginSide}>
        <div className={styles.loginCard}>
          <header className={styles.convertNowHeader}>
            <div className={styles.convertNowLogo}>
              <Image
                src="/brand/fortuno-icon-blue.png"
                alt="Fortuno"
                width={56}
                height={56}
                priority
              />
            </div>

            <div>
              <strong>Fortuno Hub</strong>
              <span>Central de automação e gestão operacional</span>
            </div>
          </header>

          <div className={styles.welcome}>
            <span>ACESSO À PLATAFORMA</span>

            <h1>Bem-vindo de volta</h1>

            <p>
              Entre com suas credenciais para acessar a central operacional.
            </p>
          </div>

          {errorMessage&&hint&&!hintSelected&&<div className={styles.errorMessage} role="alert">{errorMessage}</div>}{hint&&<div className={styles.returningProfile}><button type="button" className={styles.profileChoice} disabled={loading} onClick={()=>void selectProfile()}><Image src={hint.avatar||"/brand/fortuno-icon-blue.png"} width={96} height={96} alt={"Foto de "+hint.name} unoptimized/><strong>{hint.name}</strong><span>{loading?"Validando dispositivo…":recognized?"Continuar neste dispositivo":hintSelected?"Confirme sua senha para continuar":"Clique para entrar novamente"}</span></button><button type="button" className={styles.otherAccount} onClick={otherAccount}>Usar outra conta</button></div>}
          {(!hint||hintSelected)&&<form className={styles.form} onSubmit={handleLogin}>
            <div className={styles.field} hidden={Boolean(hint&&hintSelected)}>
              <label htmlFor="email">E-mail</label>

              <div className={styles.inputContainer}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M4 5.5h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  />

                  <path
                    d="m3 7 9 6 9-6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>

                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="seuemail@empresa.com"
                  autoComplete="email"
                  required
                />
              </div>
            </div>

            <div className={styles.field}>
              <label htmlFor="password">Senha</label>

              <div className={styles.inputContainer}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect
                    x="4"
                    y="10"
                    width="16"
                    height="11"
                    rx="2"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  />

                  <path
                    d="M8 10V7a4 4 0 0 1 8 0v3"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  />
                </svg>

                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Digite sua senha"
                  autoComplete="current-password"
                  required
                />

                <button
                  type="button"
                  className={styles.eyeButton}
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    />

                    <circle
                      cx="12"
                      cy="12"
                      r="2.7"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    />
                  </svg>
                </button>
              </div>
            </div>

            <div className={styles.options}>
              <label className={styles.checkbox}>
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(event) => setRemember(event.target.checked)}
                />

                <span className={styles.customCheckbox}>
                  {remember && "✓"}
                </span>

                <span>Lembrar meu perfil neste navegador</span>
              </label>

              <button
                type="button"
                className={styles.forgotPassword}
                onClick={() => router.push("/recuperar-senha")}
              >
                Esqueci minha senha
              </button>
            </div>

            {errorMessage && (
              <div className={styles.errorMessage} role="alert">
                <strong>Não foi possível entrar.</strong>
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="submit"
              className={styles.submitButton}
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className={styles.spinner} />
                  Entrando...
                </>
              ) : (
                <>
                  <span>Entrar na plataforma</span>
                  <span className={styles.arrow}>→</span>
                </>
              )}
            </button>
          </form>}

          <footer className={styles.footer}>
            <span>© 2026 Fortuno Gestão Financeira</span>
            <span className={styles.footerDot}>•</span>
            <Link href="/politica-de-privacidade" className={styles.privacyLink}>Política de Privacidade</Link>
            <span className={styles.footerDot}>•</span>
            <Link href="/termos-de-servico" className={styles.privacyLink}>Termos de Serviço</Link>
          </footer>
        </div>
      </section>
    </main>
  );
}
