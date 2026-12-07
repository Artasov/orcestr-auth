import { Alert, Field, Link, TextField } from "@orcestr/ui";
import type { ChangeEventHandler, ComponentType, ReactNode } from "react";

import { resolveAuthErrorMessage, useAuthMessages } from "./i18n.js";

export function AuthField({
  label,
  error,
  children,
}: {
  label: string;
  error?: ReactNode;
  children: ReactNode;
}) {
  return <Field label={label} error={error}>{children}</Field>;
}

export type AuthNavigationLinkProps = { href: string; children: ReactNode };
export type AuthNavigationLinkComponent =
  ComponentType<AuthNavigationLinkProps>;

export function AuthNavigationLink(props: AuthNavigationLinkProps) {
  return <Link fs={14} {...props} />;
}

export function AuthTextField(props: {
  value: string;
  onChange: ChangeEventHandler<HTMLInputElement>;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  disabled?: boolean;
}) {
  return <TextField size="3" {...props} />;
}

export function AuthFormError({
  error,
  fallback,
}: {
  error: unknown;
  fallback: string;
}) {
  const messages = useAuthMessages();
  if (!error) return null;
  const message = resolveAuthErrorMessage(error, messages, fallback);
  return (
    <Alert tone="danger">
      <span>{message}</span>
    </Alert>
  );
}
