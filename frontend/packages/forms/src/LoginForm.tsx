"use client";

import type { AuthMethods, AuthUser } from "@orcestr/auth-core";
import { useLogin } from "@orcestr/auth-react";
import { Button, Flex } from "@orcestr/ui";
import { useEffect, useRef, useState } from "react";

import {
  AuthField,
  AuthFormError,
  AuthTextField,
  AuthNavigationLink,
  type AuthNavigationLinkComponent,
} from "./fields.js";
import { useAuthMessages } from "./i18n.js";
import {
  buildAuthLegalPayload,
  type AuthLegalDocument,
  type AuthLegalConsentOptions,
  useAuthLegalConsent,
} from "./LegalConsent.js";
import { type OAuthButtonsOptions } from "./OAuthButtons.js";
import { AuthMethodActions } from "./AuthMethodActions.js";
import { type AuthMethodsStatusProps } from "./AuthMethodsStatus.js";

type SubmitWithConsent = (
  documents: readonly AuthLegalDocument[],
  options: AuthLegalConsentOptions | undefined,
) => Promise<void>;

export function LoginForm<TUser extends AuthUser = AuthUser>({
  methods,
  methodsPending,
  methodsError,
  onRetryMethods,
  linkComponent: NavigationLink = AuthNavigationLink,
  next = "/overview",
  forgotPasswordHref,
  registerHref,
  oauthButtons,
  oauthLegalConsent = true,
  requestConsentOnError,
  extraPayload,
  legalConsent,
  legalConsentReady = true,
  onConsentRequired,
  disabled = false,
  onSuccess,
}: {
  linkComponent?: AuthNavigationLinkComponent;
  methods?: AuthMethods;
  next?: string;
  forgotPasswordHref?: string;
  registerHref?: string;
  oauthButtons?: OAuthButtonsOptions;
  oauthLegalConsent?: boolean;
  requestConsentOnError?: (error: unknown) => boolean;
  extraPayload?: Record<string, unknown> | (() => Record<string, unknown>);
  legalConsent?: AuthLegalConsentOptions;
  legalConsentReady?: boolean;
  onConsentRequired?: () => void;
  disabled?: boolean;
  onSuccess?: (user: TUser) => void;
} & AuthMethodsStatusProps) {
  const copy = useAuthMessages();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const mutation = useLogin<TUser>({
    // LoginForm presents ordinary failures inline and handles consent challenges.
    onError: () => {},
  });
  const {reset: resetLogin} = mutation;
  const { request: requestConsent, dialog } = useAuthLegalConsent(legalConsent);
  const [oauthBusy, setOAuthBusy] = useState(false);
  const [waitingForConsent, setWaitingForConsent] = useState(false);
  const deferredConsent = useRef<SubmitWithConsent | null>(null);
  const submitting = useRef(false);
  const passwordUnavailable = methods?.email_password_allowed === false;
  const blocked = disabled || methodsPending === true || Boolean(methodsError);
  const canRequestConsent = legalConsentReady && Boolean(legalConsent?.documents.length);
  const ready =
    !blocked &&
    !passwordUnavailable &&
    !oauthBusy &&
    !waitingForConsent &&
    (legalConsentReady || Boolean(requestConsentOnError)) &&
    !mutation.isPending &&
    Boolean(username.trim() && password);

  useEffect(() => {
    const submit = deferredConsent.current;
    if (!waitingForConsent || !submit || !legalConsentReady || blocked) return;
    deferredConsent.current = null;
    if (!canRequestConsent) {
      setWaitingForConsent(false);
      return;
    }
    resetLogin();
    void requestConsent((documents) => submit(documents, legalConsent))
      .catch(() => {
        // The mutation exposes a failed response in the form.
      })
      .finally(() => setWaitingForConsent(false));
  }, [
    waitingForConsent,
    canRequestConsent,
    legalConsentReady,
    blocked,
    requestConsent,
    legalConsent,
    resetLogin,
  ]);

  function clearDeferredConsent() {
    if (!deferredConsent.current) return;
    deferredConsent.current = null;
    resetLogin();
    setWaitingForConsent(false);
  }

  const oauthPlacement = oauthButtons?.placement ?? "before-fields";
  const oauthBlock = (
    <AuthMethodActions
      methods={methods}
      next={next}
      options={oauthButtons}
      methodsPending={methodsPending}
      methodsError={methodsError}
      onRetryMethods={onRetryMethods}
      disabled={blocked || mutation.isPending || waitingForConsent || (oauthLegalConsent && !legalConsentReady)}
      onBusyChange={setOAuthBusy}
      legalConsent={legalConsent}
      request={oauthLegalConsent ? requestConsent : undefined}
    />
  );
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (!ready || submitting.current) return;
        submitting.current = true;
        try {
          const extension =
            typeof extraPayload === "function" ? extraPayload() : extraPayload;
          const submit: SubmitWithConsent = async (acceptedDocuments, options) => {
            const result = await mutation.mutateAsync({
              username,
              password,
              extraPayload: {
                ...extension,
                ...buildAuthLegalPayload(options, acceptedDocuments),
              },
            });
            onSuccess?.(result.user);
          };
          if (requestConsentOnError) {
            try {
              await submit([], legalConsent);
              return;
            } catch (error) {
              if (!requestConsentOnError(error)) return;
              if (!canRequestConsent) {
                if (!legalConsentReady && onConsentRequired) {
                  deferredConsent.current = submit;
                  setWaitingForConsent(true);
                  onConsentRequired();
                }
                return;
              }
              resetLogin();
            }
          }
          await requestConsent((documents) => submit(documents, legalConsent));
        } catch {
          // useLogin exposes submission errors through mutation.error.
        } finally {
          submitting.current = false;
        }
      }}
    >
      <Flex col g="3">
        {oauthPlacement === "before-fields" ? oauthBlock : null}
        <AuthFormError
          error={waitingForConsent ? undefined : mutation.error}
          fallback={copy.common.error}
        />
        <AuthField label={copy.login.username}>
          <AuthTextField
            value={username}
            onChange={(e) => {
              clearDeferredConsent();
              setUsername(e.target.value);
            }}
            autoComplete="username"
            disabled={passwordUnavailable || mutation.isPending}
          />
        </AuthField>
        <AuthField label={copy.common.password}>
          <AuthTextField
            value={password}
            onChange={(e) => {
              clearDeferredConsent();
              setPassword(e.target.value);
            }}
            type="password"
            autoComplete="current-password"
            disabled={passwordUnavailable || mutation.isPending}
          />
        </AuthField>
        <Button type="submit" size={3} disabled={!ready}>
          {mutation.isPending ? copy.login.submitting : copy.login.submit}
        </Button>
        {oauthPlacement === "after-submit" ? oauthBlock : null}
        {forgotPasswordHref ? (
          <NavigationLink href={forgotPasswordHref}>
            {copy.login.forgot}
          </NavigationLink>
        ) : null}
        {registerHref ? (
          <NavigationLink href={registerHref}>
            {copy.login.register}
          </NavigationLink>
        ) : null}
        {oauthPlacement === "after-links" ? oauthBlock : null}
      </Flex>
      {dialog}
    </form>
  );
}
