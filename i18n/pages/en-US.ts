import type { LocalizationResource } from "@clerk/nextjs/types";

export { default as messages } from "@/messages/en-US.json";

const account = {
  "organizationList": {
    "subtitle": "to continue to Openscholar"
  },
  "signIn": {
    "alternativePhoneCodeProvider": {
      "subtitle": "to continue to Openscholar"
    },
    "emailCode": {
      "subtitle": "to continue to Openscholar"
    },
    "emailCodeMfa": {
      "subtitle": "to continue to Openscholar"
    },
    "emailLink": {
      "subtitle": "to continue to Openscholar"
    },
    "emailLinkMfa": {
      "subtitle": "to continue to Openscholar"
    },
    "phoneCode": {
      "subtitle": "to continue to Openscholar"
    },
    "ssoBypass": {
      "code": {
        "subtitle": "to continue to Openscholar"
      }
    },
    "start": {
      "alternativePhoneCodeProvider": {
        "title": "Sign in to Openscholar with {{provider}}"
      },
      "title": "Sign in to Openscholar",
      "titleCombined": "Continue to Openscholar",
      "subtitle": "Sign in to your searches, library and screenings.",
      "subtitleCombined": "Sign in to your searches, library and screenings."
    }
  },
  "signUp": {
    "emailLink": {
      "subtitle": "to continue to Openscholar"
    },
    "start": {
      "alternativePhoneCodeProvider": {
        "title": "Sign up to Openscholar with {{provider}}"
      },
      "subtitle": "Free during the public alpha. No card required.",
      "subtitleCombined": "Free during the public alpha. No card required."
    }
  }
};

export const clerk: LocalizationResource = account;
