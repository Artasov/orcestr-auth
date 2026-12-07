"use client";

import {
  usePasswordResetConfirm,
  usePasswordResetRequest,
} from "@orcestr/auth-react";
import { Alert, Button, Flex, Text } from "@orcestr/ui";
import { useState } from "react";

import { AuthField, AuthFormError, AuthTextField } from "./fields.js";
import { useAuthMessages } from "./i18n.js";

export function ResetPasswordForm({
  email,
  onChangeEmail,
  onSuccess,
}: {
  email: string;
  onChangeEmail?: () => void;
  onSuccess?: () => void;
}) {
  const copy = useAuthMessages();
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const mutation = usePasswordResetConfirm();
  const resend = usePasswordResetRequest();
  const busy = mutation.isPending || resend.isPending;
  const ready = !busy && code.length >= 4 && password.length >= 8;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        resend.reset();
        mutation.mutate({ email, code, password }, { onSuccess });
      }}
    >
      <Flex col g="3">
        <Text role="status">
          {resend.isSuccess
            ? copy.common.sentTo.replace("{email}", email)
            : `${copy.common.email}: ${email}`}
        </Text>
        <AuthFormError
          error={resend.error ?? mutation.error}
          fallback={copy.common.error}
        />
        {mutation.isSuccess ? (
          <Alert tone="success">
            <span>{copy.reset.success}</span>
          </Alert>
        ) : null}
        <AuthField label={copy.reset.code}>
          <AuthTextField
            value={code}
            onChange={(e) =>
              setCode(e.target.value.replace(/\D/gu, "").slice(0, 16))
            }
            autoComplete="one-time-code"
            disabled={busy}
          />
        </AuthField>
        <AuthField label={copy.reset.newPassword}>
          <AuthTextField
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type="password"
            autoComplete="new-password"
            disabled={mutation.isPending}
          />
        </AuthField>
        <Button type="submit" size={3} disabled={!ready}>
          {mutation.isPending ? copy.reset.submitting : copy.reset.submit}
        </Button>
        <Button
          type="button"
          v="soft"
          disabled={busy}
          onClick={() => {
            mutation.reset();
            resend.mutate(email, { onSuccess: () => setCode("") });
          }}
        >
          {resend.isPending ? copy.verify.resending : copy.verify.resend}
        </Button>
        {onChangeEmail && (
          <Button
            type="button"
            v="ghost"
            disabled={busy}
            onClick={onChangeEmail}
          >
            {copy.common.changeEmail}
          </Button>
        )}
      </Flex>
    </form>
  );
}
