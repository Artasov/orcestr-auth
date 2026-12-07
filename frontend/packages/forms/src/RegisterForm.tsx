"use client";

import type { AuthMethods, AuthUser } from "@orcestr/auth-core";
import { useRegister } from "@orcestr/auth-react";
import { Button, Flex } from "@orcestr/ui";
import { useRef, useState, type ReactNode } from "react";

import {
  AuthField,
  AuthFormError,
  AuthTextField,
  AuthNavigationLink,
  type AuthNavigationLinkComponent,
} from "./fields.js";
import { useAuthMessages, type AuthMessages } from "./i18n.js";
import {
  buildAuthLegalPayload,
  type AuthLegalConsentOptions,
  useAuthLegalConsent,
} from "./LegalConsent.js";
import { type OAuthButtonsOptions } from "./OAuthButtons.js";
import { AuthMethodActions } from "./AuthMethodActions.js";
import { type AuthMethodsStatusProps } from "./AuthMethodsStatus.js";

type RegisterFieldLength = { min?: number; max?: number };
type RegisterFieldLengths = Partial<
  Record<"username" | "email" | "firstName" | "lastName" | "password", RegisterFieldLength>
>;

function lengthError(
  value: string,
  limits: RegisterFieldLength | undefined,
  copy: AuthMessages["common"],
) {
  if (!value || !limits) return undefined;
  const length = [...value].length;
  if (limits.min !== undefined && length < limits.min)
    return copy.minLength.replace("{count}", String(limits.min));
  if (limits.max !== undefined && length > limits.max)
    return copy.maxLength.replace("{count}", String(limits.max));
}

export function RegisterForm<TUser extends AuthUser = AuthUser>({
  loginHref,
  extraPayload,
  legalContent,
  onSuccess,
  methods,
  methodsPending,
  methodsError,
  onRetryMethods,
  linkComponent: NavigationLink = AuthNavigationLink,
  next = "/overview",
  disabled = false,
  oauthButtons,
  legalConsent,
  fieldLengths,
}: {
  loginHref?: string;
  extraPayload?: Record<string, unknown> | (() => Record<string, unknown>);
  legalContent?: ReactNode;
  onSuccess?: (user: TUser) => void;
  linkComponent?: AuthNavigationLinkComponent;
  methods?: AuthMethods;
  next?: string;
  disabled?: boolean;
  oauthButtons?: OAuthButtonsOptions;
  legalConsent?: AuthLegalConsentOptions;
  fieldLengths?: RegisterFieldLengths;
} & AuthMethodsStatusProps) {
  const copy = useAuthMessages();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const mutation = useRegister<TUser>();
  const legal = useAuthLegalConsent(legalConsent);
  const [oauthBusy, setOAuthBusy] = useState(false);
  const submitting = useRef(false);
  const passwordUnavailable = methods?.email_password_allowed === false;
  const blocked = disabled || methodsPending === true || Boolean(methodsError);
  const usernameError = lengthError(username, fieldLengths?.username, copy.common);
  const emailError = lengthError(email, fieldLengths?.email, copy.common);
  const firstNameError = lengthError(firstName, fieldLengths?.firstName, copy.common);
  const lastNameError = lengthError(lastName, fieldLengths?.lastName, copy.common);
  const passwordError = lengthError(password, { min: 8, ...fieldLengths?.password }, copy.common);
  const ready =
    !blocked &&
    !passwordUnavailable &&
    !oauthBusy &&
    !mutation.isPending &&
    Boolean(email.trim() && password) &&
    !usernameError && !emailError && !firstNameError && !lastNameError && !passwordError;
  const oauthPlacement = oauthButtons?.placement ?? "before-fields";
  const oauthBlock = (
    <AuthMethodActions
      methods={methods}
      next={next}
      options={oauthButtons}
      methodsPending={methodsPending}
      methodsError={methodsError}
      onRetryMethods={onRetryMethods}
      disabled={blocked || mutation.isPending}
      onBusyChange={setOAuthBusy}
      legalConsent={legalConsent}
      request={legal.request}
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
          await legal.request(async (acceptedDocuments) => {
            const result = await mutation.mutateAsync({
              username: username || undefined,
              email,
              password,
              first_name: firstName || undefined,
              last_name: lastName || undefined,
              ...extension,
              ...buildAuthLegalPayload(legalConsent, acceptedDocuments),
            });
            onSuccess?.(result.user);
          });
        } catch {
          // useRegister exposes submission errors through mutation.error.
        } finally {
          submitting.current = false;
        }
      }}
    >
      <Flex col g="3">
        {oauthPlacement === "before-fields" ? oauthBlock : null}
        <AuthFormError error={mutation.error} fallback={copy.common.error} />
        <AuthField label={copy.register.username} error={usernameError}>
          <AuthTextField
            disabled={passwordUnavailable || mutation.isPending}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
          />
        </AuthField>
        <AuthField label={copy.common.email} error={emailError}>
          <AuthTextField
            disabled={passwordUnavailable || mutation.isPending}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            type="email"
            autoComplete="email"
          />
        </AuthField>
        <AuthField label={copy.register.firstName} error={firstNameError}>
          <AuthTextField
            disabled={passwordUnavailable || mutation.isPending}
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            autoComplete="given-name"
          />
        </AuthField>
        <AuthField label={copy.register.lastName} error={lastNameError}>
          <AuthTextField
            disabled={passwordUnavailable || mutation.isPending}
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            autoComplete="family-name"
          />
        </AuthField>
        <AuthField label={copy.common.password} error={passwordError}>
          <AuthTextField
            disabled={passwordUnavailable || mutation.isPending}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type="password"
            autoComplete="new-password"
          />
        </AuthField>
        {legalContent}
        <Button type="submit" size={3} disabled={!ready}>
          {mutation.isPending ? copy.register.submitting : copy.register.submit}
        </Button>
        {oauthPlacement === "after-submit" ? oauthBlock : null}
        {loginHref ? (
          <NavigationLink href={loginHref}>
            {copy.register.login}
          </NavigationLink>
        ) : null}
        {oauthPlacement === "after-links" ? oauthBlock : null}
      </Flex>
      {legal.dialog}
    </form>
  );
}
