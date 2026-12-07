"use client";

import { useEmailVerification } from "@orcestr/auth-react";
import { Alert, Button, Flex } from "@orcestr/ui";
import { useState } from "react";

import { AuthField, AuthFormError, AuthTextField } from "./fields.js";
import { useAuthMessages } from "./i18n.js";

export function VerifyEmailForm({
  email,
  onSuccess,
}: {
  email?: string;
  onSuccess?: () => void;
}) {
  const copy = useAuthMessages();
  const [code, setCode] = useState("");
  const { send, confirm } = useEmailVerification();
  const busy = send.isPending || confirm.isPending;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (busy || code.length < 4) return;
        send.reset();
        confirm.mutate(code, { onSuccess });
      }}
    >
      <Flex col g="3">
        <AuthFormError
          error={confirm.error ?? send.error}
          fallback={copy.common.error}
        />
        {send.data?.sent && (
          <Alert tone="success" role="status">
            {email
              ? copy.common.sentTo.replace("{email}", email)
              : copy.verify.sent}
          </Alert>
        )}
        {send.isSuccess && !send.data?.sent && (
          <Alert tone="danger" role="alert">
            {copy.verify.sendFailed}
          </Alert>
        )}
        <AuthField label={copy.verify.code}>
          <AuthTextField
            value={code}
            onChange={(e) =>
              setCode(e.target.value.replace(/\D/gu, "").slice(0, 16))
            }
            autoComplete="one-time-code"
            disabled={busy}
          />
        </AuthField>
        <Button type="submit" size={3} disabled={busy || code.length < 4}>
          {confirm.isPending ? copy.verify.submitting : copy.verify.submit}
        </Button>
        <Button
          type="button"
          size={2}
          v="soft"
          disabled={busy}
          onClick={() => {
            confirm.reset();
            send.mutate(undefined, {
              onSuccess: ({ sent }) => {
                if (sent) setCode("");
              },
            });
          }}
        >
          {send.isPending ? copy.verify.resending : copy.verify.resend}
        </Button>
      </Flex>
    </form>
  );
}
