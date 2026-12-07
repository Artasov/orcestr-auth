"use client";

import { buildOAuthAuthorizeUrl, type OAuthProvider } from "@orcestr/auth-core";
import { Alert, Button, Flex, type FlexProps } from "@orcestr/ui";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";

import { type AuthLocale, useAuthMessages } from "./i18n.js";

export type OAuthProviderButtonProps = {
  provider: OAuthProvider;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
};

export type OAuthProviderButtonComponent =
  ComponentType<OAuthProviderButtonProps>;

export type OAuthButtonsPlacement =
  | "before-fields"
  | "after-submit"
  | "after-links";

export type OAuthAuthorizeHandler = (
  provider: OAuthProvider,
  clientId: string,
  next: string,
  callbackPayload?: Record<string, unknown>,
) => void | Promise<void>;

export type OAuthButtonsOptions = {
  placement?: OAuthButtonsPlacement;
  direction?: "row" | "column";
  align?: FlexProps["a"];
  justify?: FlexProps["j"];
  gap?: FlexProps["g"];
  className?: string;
  locale?: AuthLocale;
  buttonComponent?: OAuthProviderButtonComponent;
  buttonComponents?: Partial<
    Record<OAuthProvider, OAuthProviderButtonComponent>
  >;
  authorizeHandler?: OAuthAuthorizeHandler;
  autoAuthorizeProvider?: OAuthProvider;
  onAuthorizationError?: (error: unknown) => void;
};

export type OAuthAuthorizeRequest = {
  provider: OAuthProvider;
  authorize: (callbackPayload?: Record<string, unknown>) => Promise<void>;
};

export type OAuthButtonsProps = OAuthButtonsOptions & {
  providers: OAuthProvider[];
  clientIds: Partial<Record<OAuthProvider, string>>;
  next: string;
  disabled?: boolean;
  onAuthorize?: (
    request: OAuthAuthorizeRequest,
  ) => void | boolean | Promise<void | boolean>;
  onBusyChange?: (busy: boolean) => void;
};

function DefaultOAuthProviderButton({
  label,
  onClick,
  disabled,
  loading,
}: OAuthProviderButtonProps) {
  return (
    <Button
      type="button"
      v="soft"
      size={3}
      disabled={disabled}
      loading={loading}
      onClick={onClick}
    >
      {label}
    </Button>
  );
}

export function OAuthButtons({
  providers,
  clientIds,
  next,
  direction = "column",
  align,
  justify,
  gap = "2",
  className,
  locale,
  buttonComponent,
  buttonComponents,
  authorizeHandler,
  autoAuthorizeProvider,
  onAuthorizationError,
  onBusyChange,
  onAuthorize,
  disabled = false,
}: OAuthButtonsProps) {
  const messages = useAuthMessages();
  const copy = messages.oauth;
  const active = useRef(false);
  const [activeProvider, setActiveProvider] = useState<OAuthProvider | null>(
    null,
  );
  const [failed, setFailed] = useState(false);
  const finish = useCallback(() => {
    active.current = false;
    setActiveProvider(null);
    onBusyChange?.(false);
  }, [onBusyChange]);
  useEffect(() => {
    const resume = (event: PageTransitionEvent) => {
      if (event.persisted) finish();
    };
    window.addEventListener("pageshow", resume);
    return () => window.removeEventListener("pageshow", resume);
  }, [finish]);
  const autoAuthorizationStarted = useRef(false);
  const visible = useMemo(
    () => providers.filter((provider) => Boolean(clientIds[provider]?.trim())),
    [clientIds, providers],
  );

  const requestAuthorization = useCallback(
    async (provider: OAuthProvider) => {
      if (active.current || disabled) return;
      active.current = true;
      setActiveProvider(provider);
      onBusyChange?.(true);
      setFailed(false);
      let navigating = false;
      const authorize = async (callbackPayload?: Record<string, unknown>) => {
        const clientId = clientIds[provider] ?? "";
        if (authorizeHandler) {
          await authorizeHandler(provider, clientId, next, callbackPayload);
          return;
        }
        window.location.href = await buildOAuthAuthorizeUrl({
          provider,
          clientId,
          next,
          callbackPayload,
          locale,
        });
        navigating = true;
      };
      try {
        if (onAuthorize) await onAuthorize({ provider, authorize });
        else await authorize();
      } catch (error) {
        setFailed(true);
        onAuthorizationError?.(error);
      } finally {
        if (!navigating) finish();
      }
    },
    [
      disabled,
      onBusyChange,
      clientIds,
      authorizeHandler,
      next,
      locale,
      onAuthorize,
      onAuthorizationError,
      finish,
    ],
  );

  useEffect(() => {
    if (
      autoAuthorizationStarted.current ||
      disabled ||
      !autoAuthorizeProvider ||
      !visible.includes(autoAuthorizeProvider)
    ) {
      return;
    }
    autoAuthorizationStarted.current = true;
    void requestAuthorization(autoAuthorizeProvider);
  }, [autoAuthorizeProvider, disabled, requestAuthorization, visible]);

  if (!visible.length) return null;

  return (
    <>
      {failed && (
        <Alert tone="danger" role="alert">
          {copy.startFailed}
        </Alert>
      )}
      <Flex
        aria-busy={activeProvider !== null}
        direction={direction}
        wrap={direction === "row"}
        a={align}
        j={justify}
        g={gap}
        className={className}
      >
        {visible.map((provider) => {
          const ProviderButton =
            buttonComponents?.[provider] ??
            buttonComponent ??
            DefaultOAuthProviderButton;
          const label = copy.signInWith.replace(
            "{provider}",
            copy.providers[provider],
          );
          const onClick = () => {
            if (disabled) return;
            void requestAuthorization(provider);
          };

          return (
            <ProviderButton
              key={provider}
              provider={provider}
              label={label}
              onClick={onClick}
              disabled={disabled || activeProvider !== null}
              loading={activeProvider === provider}
            />
          );
        })}
      </Flex>
    </>
  );
}
