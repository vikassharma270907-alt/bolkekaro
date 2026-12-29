"use client";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { createContext, useContext, useEffect, useRef } from "react";

const ClerkEnabledContext = createContext(false);

export function useClerkEnabled(): boolean {
  return useContext(ClerkEnabledContext);
}

const LAST_CLERK_USER_KEY = "bolkekaro:clerk-last-user:v1";

function ClerkSessionSync() {
  const { isLoaded, userId } = useAuth();
  const prevUserIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!isLoaded) return;
    const current = userId ?? "";
    const prevInMem = prevUserIdRef.current;
    prevUserIdRef.current = current;

    let prevStored = "";
    try {
      prevStored = window.localStorage.getItem(LAST_CLERK_USER_KEY) ?? "";
      if (current) {
        window.localStorage.setItem(LAST_CLERK_USER_KEY, current);
      } else {
        window.localStorage.removeItem(LAST_CLERK_USER_KEY);
      }
    } catch {
      // Ignore storage errors
    }

    const userChangedFromNonEmpty =
      (prevStored !== "" && prevStored !== current) ||
      (prevInMem !== undefined && prevInMem !== "" && prevInMem !== current);
    const inMemChanged = prevInMem !== undefined && prevInMem !== current;

    if (userChangedFromNonEmpty) {
      try {
        window.localStorage.removeItem("bolkekaro:wins:v1");
        window.localStorage.removeItem("bolkekaro:presets:v1");
      } catch {
        // Ignore storage errors
      }
    }

    if (userChangedFromNonEmpty || inMemChanged) {
      window.dispatchEvent(new Event("bolkekaro:auth-changed"));
    }
  }, [isLoaded, userId]);

  return null;
}

interface AppAuthProviderProps {
  publishableKey: string;
  children: React.ReactNode;
}

export function AppAuthProvider({ publishableKey, children }: AppAuthProviderProps) {
  if (!publishableKey) {
    return (
      <ClerkEnabledContext.Provider value={false}>{children}</ClerkEnabledContext.Provider>
    );
  }
  return (
    <ClerkEnabledContext.Provider value={true}>
      <ClerkProvider
        publishableKey={publishableKey}
        signInUrl="/login"
        signUpUrl="/sign-up"
        signInFallbackRedirectUrl="/"
        signUpFallbackRedirectUrl="/"
        afterSignOutUrl="/"
        appearance={{
          variables: {
            colorPrimary: "#B84323",
            colorBackground: "#FFFFFF",
            borderRadius: "12px",
          },
        }}
      >
        <ClerkSessionSync />
        {children}
      </ClerkProvider>
    </ClerkEnabledContext.Provider>
  );
}
