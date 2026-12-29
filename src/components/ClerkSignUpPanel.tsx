"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { OrganizationSwitcher, SignUp, UserButton, useUser } from "@clerk/nextjs";

export function ClerkSignUpPanel() {
  const { isLoaded, isSignedIn, user } = useUser();
  const pathname = usePathname();
  const isSubRoute = Boolean(pathname && pathname !== "/sign-up" && pathname !== "/sign-up/");

  return (
    <main className="login-shell">
      <div className="login-clerk-wrap">
        <div className="login-card card login-clerk-header">
          <div className="login-brand">
            <span className="brand-mark" aria-hidden="true">
              BK
            </span>
            <div>
              <strong>BolKeKaro</strong>
              <small>Resolution 05 · Stop Procrastinating</small>
            </div>
          </div>
          <p className="eyebrow">Clerk Auth · Create Account</p>
          <h1 className="login-title">Start syncing your 2-minute wins</h1>
          <p className="login-copy">
            Create an account to save your daily IST streak and custom excuse presets across
            devices. Your Sarvam API key is never stored in your account.
          </p>

          {isLoaded && isSignedIn && user && !isSubRoute ? (
            <div className="login-user-box">
              <div className="login-user-row">
                <UserButton />
                <div className="login-user-meta">
                  <strong>{user.fullName || user.firstName || "Builder"}</strong>
                  <span>{user.primaryEmailAddress?.emailAddress || ""}</span>
                </div>
                <span className="badge-ok">Signed in</span>
              </div>
              <div className="login-org-row">
                <OrganizationSwitcher
                  hidePersonal={false}
                  afterCreateOrganizationUrl="/"
                  afterSelectOrganizationUrl="/"
                  afterSelectPersonalUrl="/"
                  afterLeaveOrganizationUrl="/"
                  createOrganizationMode="modal"
                  organizationProfileMode="modal"
                />
              </div>
              <div className="login-actions">
                <Link href="/" className="btn-primary login-link-btn">
                  Back to BolKeKaro →
                </Link>
              </div>
            </div>
          ) : null}
        </div>

        {isLoaded && (!isSignedIn || isSubRoute) ? (
          <div className="clerk-widget-mount">
            <SignUp
              routing="path"
              path="/sign-up"
              signInUrl="/login"
              fallbackRedirectUrl="/"
              signInFallbackRedirectUrl="/"
            />
          </div>
        ) : null}

        {!isSignedIn ? (
          <Link href="/" className="btn-tonal login-link-btn clerk-anon-link">
            Continue without signing in (anonymous mode)
          </Link>
        ) : null}
      </div>
    </main>
  );
}
