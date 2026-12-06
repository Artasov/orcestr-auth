"use client";

import type { AuthMethods } from "@orcestr/auth-core";
import { Alert, Button, Flex, Spinner, Text } from "@orcestr/ui";
import { AuthFormError } from "./fields.js";
import { useAuthMessages } from "./i18n.js";

export type AuthMethodsStatusProps = {
  methodsPending?: boolean;
  methodsError?: unknown;
  onRetryMethods?: () => void;
};

export function AuthMethodsStatus({
  methodsPending,
  methodsError,
  onRetryMethods,
  methods,
}: AuthMethodsStatusProps & { methods?: AuthMethods }) {
  const copy = useAuthMessages();
  if (methodsPending)
    return (
      <Flex a="center" g="2" role="status">
        <Spinner />
        <Text>{copy.common.loadingMethods}</Text>
      </Flex>
    );
  const unavailable =
    methods?.email_password_allowed === false &&
    !methods.allowed_oauth_providers.some((provider) =>
      methods.oauth_client_ids?.[provider]?.trim(),
    );
  if (!methodsError && !unavailable) return null;
  return (
    <Flex col g="2">
      {methodsError ? (
        <AuthFormError error={methodsError} fallback={copy.common.error} />
      ) : (
        <Alert tone="warning">
          {methods?.country_known === false
            ? copy.errors.country_not_supported
            : copy.common.noMethods}
        </Alert>
      )}
      {onRetryMethods ? (
        <Button type="button" v="soft" onClick={onRetryMethods}>
          {copy.common.retry}
        </Button>
      ) : null}
    </Flex>
  );
}
