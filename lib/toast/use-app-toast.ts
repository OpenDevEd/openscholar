"use client";

import { useFormatter, useTranslations } from "next-intl";
import { ResearchAccountChangedError } from "@/lib/research/binding";
import { showStyledToast } from "@/components/ui/sonner";
import { contactPage } from "@/lib/billing/contact";
import { resolveToastActionRoute } from "./action-routing";
import {
  getToastMessageKeyForErrorCode,
  resolveToastError,
  openPayment,
} from "./error-resolver";
import { classifySearchError } from "@/lib/search/search-error";
import type { ToastAction } from "./core";

function navigateTo(
  path: "/settings/ai" | "/settings/billing" | "/pricing" | "/sign-in"
) {
  if (path === "/sign-in") {
    const redirectUrl = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.href = `/sign-in?redirect_url=${redirectUrl}`;
    return;
  }
  window.location.href = path;
}

function buildActionFromRoute(
  route: "/settings/ai" | "/settings/billing" | "/pricing" | "/sign-in",
  t: ReturnType<typeof useTranslations>,
  tc: ReturnType<typeof useTranslations>
): ToastAction {
  if (route === "/sign-in") {
    return {
      label: tc("signIn"),
      onClick: () => navigateTo("/sign-in"),
      icon: "arrow-right",
    };
  }

  if (route === "/settings/ai") {
    return {
      label: t("openAISettings"),
      onClick: () => navigateTo("/settings/ai"),
      icon: "settings",
    };
  }

  if (route === "/settings/billing") {
    return {
      label: t("openBilling"),
      onClick: () => navigateTo("/settings/billing"),
      icon: "arrow-right",
    };
  }

  return {
    label: t("openPricing"),
    onClick: () => navigateTo("/pricing"),
    icon: "arrow-right",
  };
}

export type AppToastApi = {
  ai: {
    configRequired: (description?: string) => void;
    failed: (operation: string, error: unknown) => void;
  };
  search: { failed: (error: unknown) => void };
  io: {
    downloadFailed: (formatLabel: string) => void;
    uploadFailed: (formatLabel: string, error?: unknown) => void;
  };
  clipboard: {
    copyFailed: (thing: string) => void;
  };
  validation: {
    failed: (message: string) => void;
    fileType: (allowedTypes?: string) => void;
    fileSize: (maxSizeMB: number) => void;
  };
  job: {
    cancelFailed: () => void;
    deleteFailed: () => void;
    createFailed: (error?: unknown) => void;
    duplicateFailed: () => void;
    pauseFailed: () => void;
    resumeFailed: (error?: unknown) => void;
  };
  billing: {
    cancelFailed: () => void;
    portalFailed: (error?: unknown) => void;
    checkoutFailed: (error?: unknown) => void;
  };
  zotero: {
    failed: (error?: unknown) => void;
  };
  error: (title: string, description?: string, action?: ToastAction) => void;
};

/** A toast's button to pay the payment still open that a purchase was refused for (#858), when `error` is that refusal. */
export function payOpenAction(error: unknown, label: string): ToastAction | undefined {
  const url = openPayment(error)?.url;
  return url ? { label, onClick: () => window.location.assign(url), icon: "arrow-right" } : undefined;
}

export function getErrorMessage(error: unknown, fallback: string): string {
  const resolved = resolveToastError(error, fallback);
  return resolved.message;
}

export function useAppToast(): AppToastApi {
  const t = useTranslations("toast");
  const tc = useTranslations("common");
  const format = useFormatter();

  const resolveErrorDetails = (error: unknown, fallback: string) => {
    const resolved = resolveToastError(error, fallback);
    const mappedKey = getToastMessageKeyForErrorCode(resolved.code);
    const open = openPayment(error);
    return {
      code: resolved.code,
      message: open
        ? open.amount !== undefined && open.currency
          ? t("billingPaymentOpen", { amount: format.number(open.amount, { style: "currency", currency: open.currency.toUpperCase() }) })
          : resolved.message
        : mappedKey
        ? t(mappedKey)
        : resolved.isConvex
          ? t("convexUnknownError")
          : resolved.message,
    };
  };

  const getActionFromCode = (code?: string): ToastAction | undefined => {
    // Billing couldn't tell who's asking, which they can't fix themselves: the toast opens the contact form at Report a problem.
    if (code === "BILLING_AUTHENTICATION_FAILED") return { label: tc("reportProblem"), onClick: () => window.location.assign(contactPage("bug")), icon: "arrow-right" };
    const route = resolveToastActionRoute(code);
    if (!route) {
      return undefined;
    }

    const action = buildActionFromRoute(route, t, tc);

    // AI_API_KEY_REQUIRED, or free questions run out: primary = sign in, secondary = AI settings
    if (code === "AI_API_KEY_REQUIRED" || code === "AI_FREE_LIMIT_SIGNED_OUT") {
      action.secondaryAction = {
        label: t("openAISettings"),
        onClick: () => navigateTo("/settings/ai"),
        icon: "settings",
      };
    }

    return action;
  };

  return {
    ai: {
      configRequired: (description?: string) => {
        showStyledToast("error", t("aiConfigRequired"), {
          description: description || t("aiConfigRequiredDescription"),
          action: buildActionFromRoute("/settings/ai", t, tc),
        });
      },
      failed: (operation: string, error: unknown) => {
        const operationLabel = operation.trim() || t("aiOperation");
        const resolved = resolveErrorDetails(error, t("unexpectedError"));

        showStyledToast("error", t("operationFailed", { operation: operationLabel }), {
          description: resolved.message,
          action: getActionFromCode(resolved.code),
        });
      },
    },
    search: {
      failed: (error: unknown) => {
        // Classify by the structured status carried on SearchError — the error
        // message is stripped by Next in prod, so we never regex-scrape it.
        const { titleKey, descriptionKey, description } =
          classifySearchError(error);
        showStyledToast("error", t(titleKey), {
          description: descriptionKey
            ? t(descriptionKey)
            : (description ?? t("unexpectedError")),
        });
      },
    },
    io: {
      downloadFailed: (formatLabel: string) => {
        showStyledToast("error", t("downloadFailed"), {
          description: t("downloadFailedDescription", { format: formatLabel }),
        });
      },
      uploadFailed: (formatLabel: string, error?: unknown) => {
        const { message } = resolveErrorDetails(
          error,
          t("uploadFailedDescription", { format: formatLabel })
        );
        showStyledToast("error", t("uploadFailed"), {
          description: error instanceof ResearchAccountChangedError ? t("accountChanged") : message,
        });
      },
    },
    clipboard: {
      copyFailed: (thing: string) => {
        showStyledToast("error", t("failedToCopyThing", { thing }), {
          description: t("copyFailedDescription"),
        });
      },
    },
    validation: {
      failed: (message: string) => {
        showStyledToast("error", t("validationFailed"), { description: message });
      },
      fileType: (allowedTypes?: string) => {
        showStyledToast("error", t("fileTypeTitle"), {
          description: allowedTypes
            ? t("onlyFilesSupported", { allowedTypes })
            : t("fileTypeNotSupported"),
        });
      },
      fileSize: (maxSizeMB: number) => {
        showStyledToast("error", t("fileSizeTitle"), {
          description: t("fileExceedsMaxSize", { maxSizeMB }),
        });
      },
    },
    job: {
      cancelFailed: () => showStyledToast("error", t("jobCancelFailed")),
      deleteFailed: () => showStyledToast("error", t("jobDeleteFailed")),
      createFailed: (error?: unknown) => {
        const resolved = resolveErrorDetails(error, t("unexpectedError"));
        showStyledToast("error", t("jobCreateFailed"), {
          description: resolved.message,
          action: getActionFromCode(resolved.code),
        });
      },
      duplicateFailed: () => showStyledToast("error", t("jobDuplicateFailed")),
      pauseFailed: () => showStyledToast("error", t("jobPauseFailed")),
      resumeFailed: (error?: unknown) => {
        const resolved = resolveErrorDetails(error, t("jobResumeFailed"));
        showStyledToast("error", t("jobResumeFailed"), {
          description: resolved.message,
          action: getActionFromCode(resolved.code),
        });
      },
    },
    billing: {
      cancelFailed: () => showStyledToast("error", t("billingCancelFailed")),
      portalFailed: (error?: unknown) => {
        const resolved = resolveErrorDetails(error, t("billingPortalFailed"));
        showStyledToast("error", t("billingPortalFailed"), {
          description: resolved.message,
          action: getActionFromCode(resolved.code),
        });
      },
      checkoutFailed: (error?: unknown) => {
        const resolved = resolveErrorDetails(error, t("billingCheckoutFailed"));
        showStyledToast("error", t("billingCheckoutFailed"), {
          description: resolved.message,
          action: payOpenAction(error, tc("payNow")) ?? getActionFromCode(resolved.code),
        });
      },
    },
    zotero: {
      failed: (error?: unknown) => {
        const { message } = resolveErrorDetails(error, t("zoteroConnectionFailed"));
        showStyledToast("error", t("zoteroConnectionFailed"), { description: message });
      },
    },
    error: (title: string, description?: string, action?: ToastAction) => {
      showStyledToast("error", title, { description, action });
    },
  };
}
