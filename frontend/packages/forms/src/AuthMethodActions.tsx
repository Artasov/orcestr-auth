"use client";

import type { AuthMethods } from "@orcestr/auth-core";
import { Flex } from "@orcestr/ui";
import { memo } from "react";

import {
  AuthMethodsStatus,
  type AuthMethodsStatusProps,
} from "./AuthMethodsStatus.js";
import {
  buildAuthLegalPayload,
  type AuthLegalConsentOptions,
  type useAuthLegalConsent,
} from "./LegalConsent.js";
import { OAuthButtons, type OAuthButtonsOptions } from "./OAuthButtons.js";

type Props = AuthMethodsStatusProps & {
  methods?: AuthMethods;
  next: string;
  options?: OAuthButtonsOptions;
  disabled: boolean;
  legalConsent?: AuthLegalConsentOptions;
  request?: ReturnType<typeof useAuthLegalConsent>["request"];
  onBusyChange: (busy: boolean) => void;
};

export const AuthMethodActions = memo(function AuthMethodActions({
  methods,
  next,
  options,
  disabled,
  legalConsent,
  request,
  onBusyChange,
  methodsPending,
  methodsError,
  onRetryMethods,
}: Props) {
  if (!methods && !methodsPending && !methodsError) return null;
  // Keep the space used by the supported providers while their policy is loading.
  const minHeight = options?.direction === "row" ? 40 : 3 * 40 + 2 * 8;
  return (
    <Flex col j="center" style={{ minHeight }}>
      <AuthMethodsStatus
        {...{ methods, methodsPending, methodsError, onRetryMethods }}
      />
      {methods && (
        <OAuthButtons
          {...options}
          providers={methods.allowed_oauth_providers}
          clientIds={methods.oauth_client_ids ?? {}}
          next={next}
          disabled={disabled}
          onBusyChange={onBusyChange}
          onAuthorize={
            request
              ? ({ authorize }) =>
                  request((documents) =>
                    authorize(buildAuthLegalPayload(legalConsent, documents)),
                  )
              : undefined
          }
        />
      )}
    </Flex>
  );
});
