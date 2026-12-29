"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { AuthUser } from "@/lib/types";

const ERROR_MESSAGES: Record<string, string> = {
  unconfigured:
    "Google OAuth 2.0 env vars (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) are not configured on this server yet.",
  cancelled: "Google sign-in was cancelled. You can try again or continue anonymously.",
  invalid_state: "Sign-in session expired or did not match. Please try again.",
  missing_code: "Google did not return an authorization code. Please try again.",
  token_exchange_failed:
    "Could not exchange the authorization code with Google. Check redirect URI and client secret.",
  profile_fetch_failed: "Google profile lookup failed. Please try again.",
  email_unverified: "Your Google email must be verified before signing in.",
  oauth_failed: "Sign-in failed unexpectedly. Please retry or continue anonymously.",
  oauth_error: "Google returned an error during sign-in.",
};

function LoginContent() {
  const params = useSearchParams();
  const errorCode = params.get("error") || "";
  const [loading, setLoading] = useState(true);
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [dbConfigured, setDbConfigured] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [currentOrigin, setCurrentOrigin] = useState("https://bolkekaro.onrender.com");

  useEffect(() => {
    setCurrentOrigin(window.location.origin);
    fetch("/api/auth/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            oauthConfigured?: boolean;
            databaseConfigured?: boolean;
            user?: AuthUser | null;
          } | null
        ) => {
          setOauthConfigured(Boolean(data?.oauthConfigured));
          setDbConfigured(Boolean(data?.databaseConfigured));
          setUser(data?.user ?? null);
        }
      )
      .catch(() => {
        setStatusMsg("Could not reach session endpoint.");
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleLogout() {
    setSigningOut(true);
    setStatusMsg("");
    try {
      const res = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!res.ok) {
        setStatusMsg("Could not sign out right now.");
        return;
      }
      try {
        window.localStorage.removeItem("bolkekaro:wins:v1");
        window.localStorage.removeItem("bolkekaro:presets:v1");
      } catch {
        // Ignore storage errors
      }
      setUser(null);
      setStatusMsg("Signed out cleanly.");
    } catch {
      setStatusMsg("Network error signing out.");
    } finally {
      setSigningOut(false);
    }
  }

  const errorText = errorCode
    ? Object.hasOwn(ERROR_MESSAGES, errorCode)
      ? ERROR_MESSAGES[errorCode]
      : ERROR_MESSAGES.oauth_error
    : "";

  return (
    <main className="login-shell">
      <div className="login-card card">
        <div className="login-brand">
          <span className="brand-mark" aria-hidden="true">
            BK
          </span>
          <div>
            <strong>BolKeKaro</strong>
            <small>Resolution 05 · Stop Procrastinating</small>
          </div>
        </div>

        <p className="eyebrow">Account &amp; Sync</p>
        <h1 className="login-title">Sign in with Google</h1>
        <p className="login-copy">
          Sync your 2-minute wins, daily IST streak, and saved excuse presets across devices via
          OAuth 2.0 + PKCE (`S256`). Your Sarvam API key is never stored in your account.
        </p>

        {errorText ? (
          <p className="error-banner" role="alert">
            {errorText}
          </p>
        ) : null}

        {loading ? (
          <p className="micro-note">Checking session status...</p>
        ) : user ? (
          <div className="login-user-box">
            <div className="login-user-row">
              {user.picture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.picture}
                  alt=""
                  className="login-avatar"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="login-avatar-fallback" aria-hidden="true">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <div className="login-user-meta">
                <strong>{user.name}</strong>
                <span>{user.email}</span>
              </div>
              <span className="badge-ok">Signed in</span>
            </div>

            <div className="login-actions">
              <Link href="/" className="btn-primary login-link-btn">
                Back to BolKeKaro →
              </Link>
              <button
                type="button"
                className="btn-ghost"
                disabled={signingOut}
                onClick={() => void handleLogout()}
              >
                {signingOut ? "Signing out..." : "Sign out"}
              </button>
            </div>
          </div>
        ) : (
          <div className="login-actions-stack">
            {oauthConfigured ? (
              <a href="/api/auth/google?next=/" className="btn-google">
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.5 12.3c0-.8-.1-1.6-.2-2.4H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.9-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.2 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.2C.4 8.2 0 10.1 0 12s.4 3.8 1.2 5.4l4-3.1z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C18 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.6l4 3.1c.9-2.9 3.6-4.9 6.8-4.9z"
                  />
                </svg>
                Continue with Google
              </a>
            ) : (
              <div className="login-setup-box">
                <span className="sample-tag">Setup required</span>
                <p>
                  Google OAuth 2.0 routes are live, but <code>GOOGLE_CLIENT_ID</code> and{" "}
                  <code>GOOGLE_CLIENT_SECRET</code> are not set on this host yet.
                </p>
                <p className="login-setup-sub">Add these Authorized Redirect URIs in Google Cloud Console:</p>
                <pre className="hub-code">{`${currentOrigin}/api/auth/google/callback
https://bolkekaro.vercel.app/api/auth/google/callback
https://bolkekaro.onrender.com/api/auth/google/callback`}</pre>
              </div>
            )}

            <Link href="/" className="btn-tonal login-link-btn">
              Continue without signing in (anonymous mode)
            </Link>
          </div>
        )}

        {statusMsg ? (
          <p className="micro-note" role="status" aria-live="polite">
            {statusMsg}
          </p>
        ) : null}

        <div className="login-meta-row">
          <span className="chip">
            Auth: {oauthConfigured ? "Google OAuth ready" : "Env vars pending"}
          </span>
          <span className="chip">
            Storage: {dbConfigured ? "Postgres 18" : "Browser localStorage"}
          </span>
          <span className="chip">PKCE S256 · HttpOnly cookie</span>
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="login-shell">
          <div className="login-card card">
            <p className="micro-note">Loading sign-in...</p>
          </div>
        </main>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
