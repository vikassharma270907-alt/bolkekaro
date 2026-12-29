"use client";

import Link from "next/link";
import {
  OrganizationSwitcher,
  SignInButton,
  SignUpButton,
  UserButton,
  useAuth,
} from "@clerk/nextjs";

export function AuthHeaderControls() {
  const { isLoaded, isSignedIn } = useAuth();

  if (!isLoaded) {
    return (
      <Link href="/login" className="btn-ghost topbar-login-link">
        Sign in
      </Link>
    );
  }

  if (!isSignedIn) {
    return (
      <span className="clerk-header-controls">
        <SignInButton mode="redirect" fallbackRedirectUrl="/">
          <button type="button" className="btn-ghost">
            Sign in
          </button>
        </SignInButton>
        <SignUpButton mode="redirect" fallbackRedirectUrl="/">
          <button type="button" className="btn-ghost clerk-signup-btn">
            Sign up
          </button>
        </SignUpButton>
      </span>
    );
  }

  return (
    <span className="clerk-header-controls">
      <OrganizationSwitcher
        hidePersonal={false}
        afterCreateOrganizationUrl="/"
        afterSelectOrganizationUrl="/"
        afterSelectPersonalUrl="/"
        afterLeaveOrganizationUrl="/"
        createOrganizationMode="modal"
        organizationProfileMode="modal"
      />
      <UserButton />
    </span>
  );
}
