import type { LocalizationResource } from "@clerk/nextjs/types";

export { default as messages } from "@/messages/de.json";

const account = {
 "locale": "de-DE",
 "actionBlocked": {
  "subtitle": "Aus Sicherheitsgründen konnte diese Anfrage nicht abgeschlossen werden.",
  "title": "Wir konnten diese Anfrage nicht abschließen",
  "traceIdLabel": "Referenz"
 },
 "backButton": "Zurück",
 "badge__activePlan": "Aktiv",
 "badge__banned": "Gesperrt",
 "badge__canceledEndsAt": "Storniert, Endet am {{ date | shortDate('de-DE') }}",
 "badge__currentPlan": "Aktueller Plan",
 "badge__default": "Standard",
 "badge__deprovisioned": "Zugriff entzogen",
 "badge__endsAt": "Endet am {{ date | shortDate('de-DE') }}",
 "badge__expired": "Abgelaufen",
 "badge__freeTrial": "Kostenlose Testversion",
 "badge__otherImpersonatorDevice": "Anderes Imitationsgerät",
 "badge__pastDueAt": "Überfällig {{ date | shortDate('de-DE') }}",
 "badge__pastDuePlan": "Überfällig",
 "badge__primary": "Primär",
 "badge__renewsAt": "Verlängert sich am {{ date | shortDate('de-DE') }}",
 "badge__requiresAction": "Handlung erforderlich",
 "badge__startsAt": "Startet am {{ date | shortDate('de-DE') }}",
 "badge__thisDevice": "Dieses Gerät",
 "badge__trialEndsAt": "Testversion endet {{ date | shortDate('de-DE') }}",
 "badge__unverified": "Unbestätigt",
 "badge__upcomingPlan": "Bevorstehend",
 "badge__userDevice": "Benutzergerät",
 "badge__you": "Du",
 "createOrganization": {
  "formButtonSubmit": "Organisation erstellen",
  "invitePage": {
   "formButtonReset": "Überspringen"
  },
  "title": "Organisation erstellen"
 },
 "dates": {
  "lastDay": "Gestern um {{ date | timeString('de-DE') }}",
  "next6Days": "{{ date | weekday('de-DE','long') }} um {{ date | timeString('de-DE') }}",
  "nextDay": "Morgen um {{ date | timeString('de-DE') }}",
  "numeric": "{{ date | numeric('de-DE') }}",
  "previous6Days": "Letzten {{ date | weekday('de-DE','long') }} um {{ date | timeString('de-DE') }}",
  "sameDay": "Heute um {{ date | timeString('de-DE') }}"
 },
 "dividerText": "oder",
 "footerActionLink__alternativePhoneCodeProvider": "Code stattdessen per SMS senden",
 "footerActionLink__useAnotherMethod": "Verwenden Sie eine andere Methode",
 "footerPageLink__help": "Hilfe",
 "footerPageLink__privacy": "Datenschutz",
 "footerPageLink__terms": "Bedingungen",
 "formButtonPrimary": "Fortsetzen",
 "formButtonPrimary__verify": "Verifizieren",
 "formFieldAction__forgotPassword": "Passwort vergessen?",
 "formFieldAction__hidePassword": "Passwort verbergen",
 "formFieldAction__showPassword": "Passwort anzeigen",
 "formFieldError__matchingPasswords": "Passwörter stimmen überein.",
 "formFieldError__notMatchingPasswords": "Passwörter stimmen nicht überein.",
 "formFieldError__verificationLinkExpired": "Der Bestätigungslink ist abgelaufen. Bitte fordern Sie einen neuen Link an.",
 "formFieldHintText__optional": "Optional",
 "formFieldHintText__slug": "Der Slug ist eine für Menschen lesbare ID. Sie muss einzigartig sein und wird oft in URLs verwendet.",
 "formFieldInputPlaceholder__apiKeyDescription": "Geben Sie eine Beschreibung an",
 "formFieldInputPlaceholder__apiKeyExpirationDate": "Geben Sie ein Ablaufdatum an",
 "formFieldInputPlaceholder__apiKeyName": "Geben Sie einen Namen an",
 "formFieldInputPlaceholder__backupCode": "Sicherheitscode eingeben",
 "formFieldInputPlaceholder__confirmDeletionUserAccount": "Konto löschen",
 "formFieldInputPlaceholder__emailAddress": "E-Mail-Adresse eingeben",
 "formFieldInputPlaceholder__emailAddress_username": "E-Mail-Adresse oder Benutzername eingeben",
 "formFieldInputPlaceholder__emailAddresses": "example@email.com, example2@email.com",
 "formFieldInputPlaceholder__firstName": "Vorname eingeben",
 "formFieldInputPlaceholder__lastName": "Nachname eingeben",
 "formFieldInputPlaceholder__organizationDomain": "Organisations-Domain eingeben",
 "formFieldInputPlaceholder__organizationDomainEmailAddress": "E-Mail-Adresse der Organisations-Domain eingeben",
 "formFieldInputPlaceholder__organizationName": "Name der Organisation eingeben",
 "formFieldInputPlaceholder__organizationSlug": "my-org",
 "formFieldInputPlaceholder__password": "Passwort eingeben",
 "formFieldInputPlaceholder__phoneNumber": "Telefonnummer eingeben",
 "formFieldInputPlaceholder__signUpPassword": "Passwort erstellen",
 "formFieldInputPlaceholder__username": "Benutzername eingeben",
 "formFieldInput__emailAddress_format": "Beispielformat: name@example.com",
 "formFieldLabel__apiKey": "API-Key",
 "formFieldLabel__apiKeyDescription": "Beschreibung",
 "formFieldLabel__apiKeyExpiration": "Ablaufdatum",
 "formFieldLabel__apiKeyName": "Name",
 "formFieldLabel__automaticInvitations": "Aktivieren Sie automatische Einladungen für diese Domain",
 "formFieldLabel__backupCode": "Wiederherstellungscode",
 "formFieldLabel__confirmDeletion": "Bestätigung",
 "formFieldLabel__confirmPassword": "Passwort bestätigen",
 "formFieldLabel__currentPassword": "Aktuelles Passwort",
 "formFieldLabel__emailAddress": "E-Mail-Adresse",
 "formFieldLabel__emailAddress_username": "E-Mail-Adresse oder Benutzername",
 "formFieldLabel__emailAddresses": "E-Mail-Adressen",
 "formFieldLabel__firstName": "Vorname",
 "formFieldLabel__lastName": "Nachname",
 "formFieldLabel__newPassword": "Neues Passwort",
 "formFieldLabel__organizationDomain": "Domain",
 "formFieldLabel__organizationDomainDeletePending": "Ausstehende Einladungen und Vorschläge löschen",
 "formFieldLabel__organizationDomainEmailAddress": "E-Mail-Adresse für die Verifizierung",
 "formFieldLabel__organizationDomainEmailAddressDescription": "Geben Sie eine E-Mail-Adresse dieser Domain ein, um einen Code zu erhalten und diese Domain zu verifizieren.",
 "formFieldLabel__organizationName": "Organisationsname",
 "formFieldLabel__organizationSlug": "Slug",
 "formFieldLabel__passkeyName": "Name des Passkeys",
 "formFieldLabel__password": "Passwort",
 "formFieldLabel__phoneNumber": "Telefonnummer",
 "formFieldLabel__role": "Rolle",
 "formFieldLabel__signOutOfOtherSessions": "Alle anderen Geräte abmelden",
 "formFieldLabel__username": "Benutzername",
 "identityPreviewEditButton__emailAddress": "E-Mail-Adresse bearbeiten",
 "identityPreviewEditButton__identifier": "Kennung bearbeiten",
 "identityPreviewEditButton__phoneNumber": "Telefonnummer bearbeiten",
 "lastAuthenticationStrategy": "Zuletzt verwendet",
 "maintenanceMode": "Wir führen derzeit Wartungsarbeiten durch, aber keine Sorge, es sollte nicht länger als ein paar Minuten dauern.",
 "membershipRole__admin": "Administrator",
 "membershipRole__basicMember": "Mitglied",
 "membershipRole__guestMember": "Gast",
 "paginationButton__next": "Nächste",
 "paginationButton__previous": "Vorherige",
 "paginationRowText__displaying": "Anzeigen",
 "paginationRowText__of": "von",
 "reverification": {
  "alternativeMethods": {
   "actionLink": "Klicken Sie hier, um eine alternative Methode zu verwenden",
   "actionText": "Verwenden Sie eine alternative Verifizierungsmethode",
   "blockButton__backupCode": "Mit Wiederherstellungscode verifizieren",
   "blockButton__emailCode": "Mit E-Mail-Code verifizieren",
   "blockButton__passkey": "Verwenden Sie Ihren Passkey",
   "blockButton__password": "Mit Passwort verifizieren",
   "blockButton__phoneCode": "Mit SMS-Code verifizieren",
   "blockButton__totp": "Mit TOTP verifizieren",
   "getHelp": {
    "blockButton__emailSupport": "E-Mail-Support kontaktieren",
    "content": "Wenn Sie Hilfe benötigen, wenden Sie sich bitte an unseren Support.",
    "title": "Hilfe erhalten"
   },
   "subtitle": "Wählen Sie eine Methode, um sich zu verifizieren",
   "title": "Verifizierung erforderlich"
  },
  "backupCodeMfa": {
   "subtitle": "Verwenden Sie den Wiederherstellungscode, der Ihnen bei der Registrierung zur Verfügung gestellt wurde.",
   "title": "Wiederherstellungscode Verifizierung"
  },
  "emailCode": {
   "formTitle": "Geben Sie den Code ein, den wir an Ihre E-Mail-Adresse gesendet haben.",
   "resendButton": "Code erneut senden",
   "subtitle": "Überprüfen Sie Ihre E-Mail auf den Verifizierungscode.",
   "title": "E-Mail-Code Verifizierung"
  },
  "noAvailableMethods": {
   "message": "Es sind keine Verifizierungsmethoden mehr verfügbar.",
   "subtitle": "Bitte kontaktieren Sie den Support, um Hilfe zu erhalten.",
   "title": "Keine verfügbaren Methoden"
  },
  "passkey": {
   "blockButton__passkey": "Verwenden Sie Ihren Passkey",
   "subtitle": "Die Verwendung Ihres Passkeys bestätigt Ihre Identität. Ihr Gerät kann nach Ihrem Fingerabdruck, Gesicht oder Bildschirmsperre fragen.",
   "title": "Verwenden Sie Ihren Passkey"
  },
  "password": {
   "actionLink": "Passwort zurücksetzen",
   "subtitle": "Geben Sie Ihr Passwort ein, um fortzufahren.",
   "title": "Passwort-Verifizierung"
  },
  "phoneCode": {
   "formTitle": "Geben Sie den Code ein, den wir an Ihre Telefonnummer gesendet haben.",
   "resendButton": "Code erneut senden",
   "subtitle": "Überprüfen Sie Ihre SMS-Nachricht auf den Verifizierungscode.",
   "title": "SMS-Code Verifizierung"
  },
  "phoneCodeMfa": {
   "formTitle": "Geben Sie den Code ein, den wir Ihnen per SMS gesendet haben.",
   "resendButton": "Code erneut senden",
   "subtitle": "Überprüfen Sie Ihre SMS auf den Verifizierungscode.",
   "title": "SMS-Code (MFA) Verifizierung"
  },
  "totpMfa": {
   "formTitle": "Geben Sie den Code aus Ihrer Authentifikator-App ein.",
   "subtitle": "Verwenden Sie die Authentifikator-App, die Sie eingerichtet haben.",
   "title": "TOTP-Verifizierung (MFA)"
  }
 },
 "searchInput": {
  "action__clear": "Suche löschen"
 },
 "signIn": {
  "accountSwitcher": {
   "action__addAccount": "Konto hinzufügen",
   "action__signOutAll": "Von allen Konten abmelden",
   "subtitle": "Wählen Sie das Konto, mit dem Sie fortfahren möchten.",
   "title": "Wählen Sie ein Konto"
  },
  "alternativeMethods": {
   "actionLink": "Hilfe",
   "actionText": "Haben Sie keine davon?",
   "blockButton__backupCode": "Verwenden Sie einen Wiederherstellungscode",
   "blockButton__emailCode": "Code an {{identifier}} senden",
   "blockButton__emailLink": "Link senden an {{identifier}}",
   "blockButton__passkey": "Melden Sie sich mit Ihrem Passkey an",
   "blockButton__password": "Melden Sie sich mit Ihrem Passwort an",
   "blockButton__phoneCode": "Code an {{identifier}} senden",
   "blockButton__totp": "Verwenden Sie Ihre Authentifizierungs-App",
   "getHelp": {
    "blockButton__emailSupport": "Unterstützung per E-Mail",
    "content": "Wenn Sie Schwierigkeiten haben, sich mit Ihrem Konto anzumelden, senden Sie uns eine E-Mail und wir werden mit Ihnen zusammenarbeiten, um den Zugriff so schnell wie möglich wiederherzustellen.",
    "title": "Hilfe"
   },
   "subtitle": "Haben Sie Probleme? Sie können eine der folgenden Methoden zur Anmeldung verwenden.",
   "title": "Verwenden Sie eine andere Methode"
  },
  "alternativePhoneCodeProvider": {
   "formTitle": "Bestätigungscode",
   "resendButton": "Bestätigungscode nicht erhalten? Erneut senden",
   "subtitle": "weiter zu Openscholar",
   "title": "Überprüfen Sie {{provider}}"
  },
  "backupCodeMfa": {
   "subtitle": "weiter zu Openscholar",
   "title": "Geben Sie einen Wiederherstellungscode ein"
  },
  "emailCode": {
   "formTitle": "Bestätigungscode",
   "resendButton": "Code erneut senden",
   "subtitle": "weiter zu Openscholar",
   "title": "Überprüfen Sie Ihren Posteingang"
  },
  "emailCodeMfa": {
   "formTitle": "Überprüfen Sie Ihren Posteingang",
   "resendButton": "Bestätigungscode nicht erhalten? Erneut senden",
   "subtitle": "weiter zu Openscholar",
   "title": "Überprüfen Sie Ihren Posteingang"
  },
  "emailLink": {
   "clientMismatch": {
    "subtitle": "Die Anfrage stammt von einem nicht kompatiblen Client.",
    "title": "Client-Kompatibilitätsfehler"
   },
   "expired": {
    "subtitle": "Kehren Sie zum ursprünglichen Tab zurück, um fortzufahren.",
    "title": "Dieser Bestätigungslink ist abgelaufen"
   },
   "failed": {
    "subtitle": "Kehren Sie zum ursprünglichen Tab zurück, um fortzufahren.",
    "title": "Dieser Bestätigungslink ist ungültig"
   },
   "formSubtitle": "Verwenden Sie den an Ihre E-Mail gesendeten Bestätigungslink",
   "formTitle": "Bestätigungslink",
   "loading": {
    "subtitle": "Sie werden in Kürze weitergeleitet",
    "title": "Einloggen..."
   },
   "resendButton": "Link erneut senden",
   "subtitle": "weiter zu Openscholar",
   "title": "Überprüfen Sie Ihren Posteingang",
   "unusedTab": {
    "title": "Sie können diesen Tab schließen"
   },
   "verified": {
    "subtitle": "Sie werden in Kürze weitergeleitet",
    "title": "Erfolgreich angemeldet"
   },
   "verifiedSwitchTab": {
    "subtitle": "Kehren Sie zum ursprünglichen Tab zurück, um fortzufahren",
    "subtitleNewTab": "Kehren Sie zum neu geöffneten Tab zurück, um fortzufahren",
    "titleNewTab": "In einem anderen Tab angemeldet"
   },
   "verifiedTransferable": {
    "subtitle": "Kehren Sie zum ursprünglichen Tab zurück, um fortzufahren",
    "title": "E-Mail-Adresse bestätigt"
   }
  },
  "emailLinkMfa": {
   "formSubtitle": "Verwenden Sie den an Ihre E-Mail gesendeten Bestätigungslink",
   "resendButton": "Keinen Link erhalten? Erneut senden",
   "subtitle": "weiter zu Openscholar",
   "title": "Überprüfen Sie Ihren Posteingang"
  },
  "enterpriseConnections": {
   "subtitle": "Wählen Sie ein Unternehmenskonto aus, um fortzufahren.",
   "title": "Konto auswählen"
  },
  "enterpriseSSO": {
   "formButtonPrimary": "Mit SSO fortfahren"
  },
  "forgotPassword": {
   "formTitle": "Passwort-Code zurücksetzen",
   "resendButton": "Sie haben keinen Code erhalten? Erneut senden",
   "subtitle": "um Passwort zurückzusetzen",
   "subtitle_email": "Geben Sie zunächst den an Ihre E-Mail gesendeten Code ein",
   "subtitle_phone": "Geben Sie zunächst den auf Ihr Mobiltelefon geschickten Code ein",
   "title": "Passwort zurücksetzen"
  },
  "forgotPasswordAlternativeMethods": {
   "blockButton__resetPassword": "Passwort zurücksetzen",
   "label__alternativeMethods": "Oder melden Sie sich mit einer anderen Methode an",
   "title": "Passwort vergessen?"
  },
  "newDeviceVerificationNotice": "Sie melden sich von einem neuen Gerät an. Wir bitten um eine Überprüfung, um Ihr Konto sicher zu halten.",
  "noAvailableMethods": {
   "message": "Die Anmeldung kann nicht fortgesetzt werden. Es ist kein Authentifizierungsfaktor verfügbar.",
   "subtitle": "Ein Fehler ist aufgetreten",
   "title": "Anmeldung nicht möglich"
  },
  "passkey": {
   "subtitle": "Die Verwendung Ihres Passkeys bestätigt, dass Sie es sind. Ihr Gerät kann nach Ihrem Fingerabdruck, Ihrem Gesicht oder der Bildschirmsperre fragen.",
   "title": "Verwenden Sie Ihren Passkey"
  },
  "password": {
   "actionLink": "Verwenden Sie eine andere Methode",
   "subtitle": "weiter zu Openscholar",
   "title": "Geben Sie Ihr Passwort ein"
  },
  "passwordCompromised": {
   "title": "Passwort kompromittiert"
  },
  "passwordPwned": {
   "title": "Passwort kompromittiert"
  },
  "passwordUntrusted": {
   "title": "Passwort nicht vertrauenswürdig"
  },
  "phoneCode": {
   "formTitle": "Bestätigungscode",
   "resendButton": "Code erneut senden",
   "subtitle": "weiter zu Openscholar",
   "title": "Schauen Sie auf Ihr Telefon"
  },
  "phoneCodeMfa": {
   "formTitle": "Bestätigungscode",
   "resendButton": "Code erneut senden",
   "subtitle": "Um fortzufahren, geben Sie bitte den Bestätigungscode ein, der an Ihre Telefonnummer gesendet wurde",
   "title": "Schauen Sie auf Ihr Telefon"
  },
  "protectCheck": {
   "loading": "Wird geladen…",
   "retryButton": "Erneut versuchen",
   "subtitle": "Bitte warten Sie, während wir Ihre Anfrage überprüfen.",
   "title": "Ihre Anfrage wird überprüft"
  },
  "resetPassword": {
   "formButtonPrimary": "Passwort zurücksetzen",
   "requiredMessage": "Es existiert bereits ein Konto mit einer nicht verifizierten E-Mail Adresse. Bitte setzen Sie Ihr Passwort zur Sicherheit zurück.",
   "successMessage": "Ihr Passwort wurde erfolgreich geändert. Bitte warten Sie einen Moment, um Sie anzumelden.",
   "title": "Neues Passwort setzen"
  },
  "resetPasswordMfa": {
   "detailsLabel": "Bevor wir Ihr Passwort zurücksetzen können, müssen wir Ihre Identität überprüfen."
  },
  "ssoBypass": {
   "actionLink": "SSO nicht möglich?",
   "code": {
    "resendButton": "Keinen Code erhalten? Erneut senden",
    "subtitle": "um zu Openscholar fortzufahren",
    "title": "Prüfen Sie Ihre E-Mails"
   },
   "notice": "Ihre Organisation verlangt Single Sign-on. Wenn Sie ohne SSO fortfahren, wird das protokolliert."
  },
  "start": {
   "actionLink": "Registrieren",
   "actionLink__join_waitlist": "Warteliste beitreten",
   "actionLink__use_email": "E-Mail nutzen",
   "actionLink__use_email_username": "E-Mail oder Benutzernamen nutzen",
   "actionLink__use_passkey": "Passkey nutzen",
   "actionLink__use_phone": "Mobiltelefon nutzen",
   "actionLink__use_username": "Benutzername nutzen",
   "actionText": "Kein Account?",
   "actionText__join_waitlist": "Warteliste beitreten",
   "alternativePhoneCodeProvider": {
    "actionLink": "Andere Methode verwenden",
    "label": "{{provider}} Telefonnummer",
    "subtitle": "Geben Sie Ihre Telefonnummer ein, um einen Bestätigungscode per {{provider}} zu erhalten.",
    "title": "In Openscholar mit {{provider}} einloggen"
   },
   "subtitle": "Melden Sie sich an, um auf Ihre Suchen, Bibliothek und Screenings zuzugreifen.",
   "title": "In Openscholar einloggen",
   "titleCombined": "Weiter zu Openscholar",
   "subtitleCombined": "Melden Sie sich an, um auf Ihre Suchen, Bibliothek und Screenings zuzugreifen."
  },
  "totpMfa": {
   "formTitle": "Bestätigungscode",
   "subtitle": "Um fortzufahren, geben Sie bitte den Verifizierungscode ein, der von Ihrer Authenticator-App generiert wurde.",
   "title": "Bestätigung in zwei Schritten"
  },
  "web3Solana": {
   "subtitle": "Wähle unten eine Wallet aus, um dich anzumelden",
   "title": "Mit Solana anmelden"
  }
 },
 "signInEnterPasswordTitle": "Geben Sie Ihr Passwort ein",
 "signUp": {
  "alternativePhoneCodeProvider": {
   "resendButton": "Bestätigungscode nicht erhalten? Erneut senden",
   "subtitle": "Geben Sie den Bestätigungscode ein, der an {{provider}} gesendet wurde",
   "title": "{{provider}} verifizieren"
  },
  "continue": {
   "actionLink": "Einloggen",
   "actionText": "Haben Sie ein Konto?",
   "subtitle": "weiter zu Openscholar",
   "title": "Füllen Sie fehlende Felder aus"
  },
  "emailCode": {
   "formSubtitle": "Geben Sie den Bestätigungscode ein, der an Ihre E-Mail-Adresse gesendet wurde",
   "formTitle": "Bestätigungscode",
   "resendButton": "Code erneut senden",
   "subtitle": "weiter zu Openscholar",
   "title": "Bestätigen Sie Ihre E-Mail"
  },
  "emailLink": {
   "clientMismatch": {
    "subtitle": "Die Anfrage konnte nicht verarbeitet werden, da der Client nicht kompatibel ist.",
    "title": "Fehler: Inkompatibler Client"
   },
   "formSubtitle": "Verwenden Sie den an Ihre E-Mail-Adresse gesendeten Bestätigungslink",
   "formTitle": "Bestätigungslink",
   "loading": {
    "title": "Anmeldung..."
   },
   "resendButton": "Link erneut senden",
   "subtitle": "weiter zu Openscholar",
   "title": "Bestätigen Sie Ihre E-Mail",
   "verified": {
    "title": "Erfolgreich angemeldet"
   },
   "verifiedSwitchTab": {
    "subtitle": "Kehren Sie zum neu geöffneten Tab zurück, um fortzufahren",
    "subtitleNewTab": "Kehren Sie zum vorherigen Tab zurück, um fortzufahren",
    "title": "E-Mail erfolgreich verifiziert"
   }
  },
  "enterpriseConnections": {
   "subtitle": "Wählen Sie ein Unternehmenskonto aus, um fortzufahren.",
   "title": "Konto auswählen"
  },
  "legalConsent": {
   "checkbox": {
    "label__onlyPrivacyPolicy": "Ich stimme der {{ privacyPolicyLink || link(\"Datenschutzerklärung\") }} zu",
    "label__onlyTermsOfService": "Ich stimme den {{ termsOfServiceLink || link(\"Nutzungsbedingungen\") }} zu",
    "label__termsOfServiceAndPrivacyPolicy": "Ich stimme den {{ termsOfServiceLink || link(\"Nutzungsbedingungen\") }} und der {{ privacyPolicyLink || link(\"Datenschutzerklärung\") }} zu"
   },
   "continue": {
    "subtitle": "Bitte lesen und akzeptieren Sie die Bedingungen, um fortzufahren",
    "title": "Rechtliche Einwilligung"
   }
  },
  "phoneCode": {
   "formSubtitle": "Geben Sie den Bestätigungscode ein, der an Ihre Telefonnummer gesendet wurde",
   "formTitle": "Bestätigungscode",
   "resendButton": "Code erneut senden",
   "subtitle": "weiter zu Openscholar",
   "title": "Verifizieren Sie Ihre Telefonnummer"
  },
  "protectCheck": {
   "loading": "Wird geladen…",
   "retryButton": "Erneut versuchen",
   "subtitle": "Bitte warten Sie, während wir Ihre Anfrage überprüfen.",
   "title": "Ihre Anfrage wird überprüft"
  },
  "restrictedAccess": {
   "actionLink": "Mehr erfahren",
   "actionText": "Zugang verweigert?",
   "blockButton__emailSupport": "E-Mail-Support kontaktieren",
   "blockButton__joinWaitlist": "Warteliste beitreten",
   "subtitle": "Ihr Zugang ist momentan eingeschränkt.",
   "subtitleWaitlist": "Treten Sie der Warteliste bei, um Benachrichtigungen zu erhalten.",
   "title": "Zugang verweigert"
  },
  "start": {
   "actionLink": "Einloggen",
   "actionLink__use_email": "Mit E-Mail einloggen",
   "actionLink__use_phone": "Mit Telefonnummer einloggen",
   "actionText": "Haben Sie ein Konto?",
   "alternativePhoneCodeProvider": {
    "actionLink": "Andere Methode verwenden",
    "label": "{{provider}} Telefonnummer",
    "subtitle": "Geben Sie Ihre Telefonnummer ein, um einen Bestätigungscode per {{provider}} zu erhalten.",
    "title": "In Openscholar mit {{provider}} anmelden"
   },
   "subtitle": "Kostenlos während der öffentlichen Alpha. Keine Karte erforderlich.",
   "subtitleCombined": "Kostenlos während der öffentlichen Alpha. Keine Karte erforderlich.",
   "title": "Erstellen Sie Ihr Konto",
   "titleCombined": "Erstellen Sie Ihr Konto"
  },
  "web3Solana": {
   "subtitle": "Wählen Sie unten eine Wallet aus, um sich zu registrieren",
   "title": "Mit Solana registrieren"
  }
 },
 "socialButtonsBlockButton": "Weiter mit {{provider|titleize}}",
 "socialButtonsBlockButtonManyInView": "{{provider|titleize}}",
 "unstable__errors": {
  "action_blocked": "Diese Aktion konnte nicht abgeschlossen werden. Versuchen Sie es später erneut oder wenden Sie sich an den Support, wenn das Problem weiterhin besteht.",
  "already_a_member_in_organization": "Sie sind bereits Mitglied in dieser Organisation.",
  "api_key_name_already_exists": "Der Name des API-Schlüssels ist bereits vergeben.",
  "api_key_usage_exceeded": "Sie haben Ihr Nutzungslimit erreicht. Sie können das Limit aufheben, indem Sie auf einen kostenpflichtigen Tarif wechseln.",
  "avatar_file_size_exceeded": "Die Dateigröße überschreitet das Maximum von 10 MB. Bitte wählen Sie eine kleinere Datei.",
  "avatar_file_type_invalid": "Dateityp wird nicht unterstützt. Bitte laden Sie ein JPG-, PNG-, GIF- oder WEBP-Bild hoch.",
  "captcha_invalid": "Anmeldung aufgrund fehlgeschlagener Sicherheitsüberprüfung nicht erfolgreich. Bitte versuchen Sie es erneut oder kontaktieren Sie uns für weitere Unterstützung.",
  "captcha_unavailable": "Die Anmeldung ist aufgrund einer fehlgeschlagenen Bot-Validierung fehlgeschlagen. Bitte aktualisieren Sie die Seite, um es erneut zu versuchen, oder wenden Sie sich an den Support, um weitere Unterstützung zu erhalten.",
  "form_code_incorrect": "Der eingegebene Code ist falsch. Bitte überprüfen Sie ihn und versuchen Sie es erneut.",
  "form_email_address_blocked": "Temporäre E-Mail-Dienste werden nicht unterstützt. Bitte verwenden Sie Ihre reguläre E-Mail-Adresse, um ein Konto zu erstellen.",
  "form_identifier_exists__email_address": "Diese E-Mail-Adresse ist bereits vergeben. Bitte wählen Sie eine andere.",
  "form_identifier_not_found": "Wir konnten kein Konto mit diesen Details finden.",
  "form_new_password_matches_current": "Das neue Passwort darf nicht mit dem aktuellen Passwort übereinstimmen.",
  "form_param_format_invalid": "Das Format des eingegebenen Parameters ist ungültig.",
  "form_param_format_invalid__email_address": "Bitte geben Sie eine gültige E-Mail-Adresse ein.",
  "form_param_nil": "Ein erforderliches Feld wurde nicht ausgefüllt. Bitte überprüfen Sie Ihre Eingaben.",
  "form_password_incorrect": "Das eingegebene Passwort ist falsch.",
  "form_password_length_too_short": "Das Passwort ist zu kurz. Es muss mindestens 8 Zeichen lang sein.",
  "form_password_matches_identifier": "Das Passwort darf nicht Ihrer E-Mail-Adresse, Telefonnummer oder Ihrem Benutzernamen entsprechen. Verwenden Sie aus Sicherheitsgründen bitte ein anderes Passwort.",
  "form_password_not_strong_enough": "Passwort nicht stark genug.",
  "form_password_or_identifier_incorrect": "Passwort oder E-Mail-Adresse ist falsch. Versuchen Sie es erneut oder verwenden Sie eine andere Methode.",
  "form_password_pwned": "Das gewählte Passwort wurde bei einem Datenleck im Internet gefunden. Wählen Sie aus Sicherheitsgründen bitte ein anderes Passwort.",
  "form_password_pwned__sign_in": "Dieses Passwort wurde in einem Datenleck gefunden und kann nicht verwendet werden. Bitte setzen Sie Ihr Passwort zurück.",
  "form_password_untrusted__sign_in": "Ihr Passwort ist möglicherweise kompromittiert. Melden Sie sich zum Schutz Ihres Kontos bitte mit einer anderen Methode an. Nach der Anmeldung müssen Sie Ihr Passwort zurücksetzen.",
  "form_password_validation_failed": "Falsches Passwort.",
  "form_username_invalid_length": "Der Benutzername muss zwischen 3 und 30 Zeichen lang sein.",
  "form_username_needs_non_number_char": "Ihr Benutzername muss mindestens ein nicht-numerisches Zeichen enthalten.",
  "identification_deletion_failed": "Sie können Ihre letzte Kennung nicht löschen.",
  "insufficient_seats_change_plan": "Ihre Organisation hat nicht genügend Plätze, um die gewünschte Anzahl an Mitgliedern einzuladen. Wechseln Sie bitte zu einem Tarif, der die Anzahl der Mitglieder unterstützt, die Sie einladen möchten.",
  "insufficient_seats_contact_support": "Ihre Organisation hat nicht genügend Plätze, um die gewünschte Anzahl an Mitgliedern einzuladen. Bitte wenden Sie sich an den Support.",
  "not_allowed_access": "Die E-Mail-Adresse oder Telefonnummer ist für die Anmeldung nicht zulässig. Dies kann daran liegen, dass Ihre E-Mail-Adresse die Zeichen '+', '=', '#' oder '.' enthält, Sie eine Domain verwenden, die mit einem temporären E-Mail-Dienst verknüpft ist, oder dass Sie explizit gesperrt sind. Wenn Sie glauben, dass dies ein Fehler ist, wenden Sie sich bitte an den Support.",
  "oauth_access_denied": "Sie haben den Zugriff auf Ihr Konto nicht erlaubt.",
  "organization_membership_quota_exceeded": "Sie haben Ihr Limit an Organisationsmitgliedschaften einschließlich ausstehender Einladungen erreicht.",
  "organization_not_found_or_unauthorized": "Sie sind kein Mitglied dieser Organisation mehr. Bitte wählen Sie eine andere aus oder erstellen Sie eine neue.",
  "organization_not_found_or_unauthorized_with_create_organization_disabled": "Sie sind kein Mitglied dieser Organisation mehr. Bitte wählen Sie eine andere aus.",
  "passkey_already_exists": "Auf diesem Gerät ist bereits ein Passkey registriert.",
  "passkey_not_supported": "Passkeys werden auf diesem Gerät nicht unterstützt.",
  "passkey_pa_not_supported": "Die Registrierung erfordert einen Plattformauthentifikator, der vom Gerät nicht unterstützt wird.",
  "passkey_registration_cancelled": "Die Passkey-Registrierung wurde abgebrochen oder das Zeitlimit wurde überschritten.",
  "passkey_retrieval_cancelled": "Die Passkey-Registrierung wurde abgebrochen oder das Zeitlimit wurde überschritten.",
  "passwordComplexity": {
   "maximumLength": "weniger als {{length}} Zeichen lang sein",
   "minimumLength": "mindestens {{length}} Zeichen lang sein",
   "requireLowercase": "einen Kleinbuchstaben enthalten",
   "requireNumbers": "eine Zahl enthalten",
   "requireSpecialCharacter": "ein Sonderzeichen enthalten",
   "requireUppercase": "einen Großbuchstaben enthalten",
   "sentencePrefix": "Das Passwort muss"
  },
  "protect_check_execution_failed": "Die Überprüfung wurde nicht abgeschlossen. Bitte versuchen Sie es erneut.",
  "protect_check_invalid_script": "Die Überprüfung konnte nicht geladen werden. Wenden Sie sich an den Support, wenn das Problem weiterhin besteht.",
  "protect_check_invalid_sdk_url": "Die Überprüfung konnte nicht gestartet werden. Bitte wenden Sie sich an den Support.",
  "protect_check_required": "Diese Anmeldung erfordert einen zusätzlichen Überprüfungsschritt, der hier nicht angezeigt werden kann. Versuchen Sie es erneut oder verwenden Sie eine andere Anmeldemethode.",
  "protect_check_script_load_failed": "Die Überprüfung konnte nicht geladen werden. Ursache kann ein Netzwerkproblem oder eine Content Security Policy sein, die das Prüfskript blockiert. Versuchen Sie es erneut oder wenden Sie sich an den Support.",
  "protect_check_timed_out": "Die Überprüfung wurde nicht rechtzeitig abgeschlossen. Bitte versuchen Sie es erneut.",
  "protect_check_unsupported_environment": "Die Überprüfung wird in dieser Umgebung nicht unterstützt. Fahren Sie in einem Standardbrowser fort oder wenden Sie sich an den Support.",
  "session_exists": "Sie sind bereits angemeldet.",
  "sso_bypass_domain_not_served": "Dieses Mitglied konnte nicht hinzugefügt werden, weil seine E-Mail-Adresse von keiner Verbindung abgedeckt wird.",
  "ticket_expired_code": "Dieser Link ist abgelaufen. Starten Sie den Vorgang erneut oder fordern Sie einen neuen Link an.",
  "ticket_invalid_code": "Dieser Link ist nicht mehr gültig oder wurde bereits verwendet. Starten Sie den Vorgang erneut oder fordern Sie einen neuen Link an.",
  "too_many_requests": "Zu viele Anfragen. Bitte versuchen Sie es gleich noch einmal.",
  "too_many_unverified_identifications": "Für dieses Konto sind zu viele Bestätigungen ausstehend. Entfernen Sie eine nicht bestätigte E-Mail-Adresse, Telefonnummer oder Wallet, die Sie nicht mehr benötigen, oder warten Sie einige Minuten, bis ein unvollständiges Passkey-Setup abgelaufen ist, und versuchen Sie es dann erneut.",
  "verification_expired": "Diese Überprüfung ist abgelaufen. Bitte versuchen Sie es erneut.",
  "verification_failed": "Zu viele fehlgeschlagene Versuche. Versuchen Sie es mit derselben oder einer anderen Methode erneut.",
  "web3_missing_identifier": "Eine Web3 Wallet-Erweiterung wurde nicht gefunden. Bitte installieren Sie eine, um fortzufahren.",
  "web3_signature_request_rejected": "Du hast die Signaturanfrage abgelehnt. Bitte versuche es erneut, um fortzufahren.",
  "web3_solana_signature_generation_failed": "Beim Erstellen der Signatur ist ein Fehler aufgetreten. Bitte versuchen Sie es erneut, um fortzufahren.",
  "zxcvbn": {
   "couldBeStronger": "Ihr Passwort funktioniert, könnte aber besser sein. Versuchen Sie, mehr Zeichen hinzuzufügen.",
   "goodPassword": "Ihr Passwort erfüllt alle notwendigen Anforderungen.",
   "notEnough": "Ihr Passwort ist nicht stark genug.",
   "suggestions": {
    "allUppercase": "Einige, aber nicht alle Buchstaben groß schreiben.",
    "anotherWord": "Weitere Wörter, die weniger häufig vorkommen, hinzufügen.",
    "associatedYears": "Jahre, die mit persönlichen Daten in Verbindung gebracht werden können, vermeiden.",
    "capitalization": "Nicht nur den ersten Buchstaben groß schreiben.",
    "dates": "Daten, die mit persönlichen Daten in Verbindung gebracht werden können, vermeiden.",
    "l33t": "Vorhersehbare Buchstabenersetzungen wie '@' für 'a' vermeiden.",
    "longerKeyboardPattern": "Längere Tastaturmuster in unterschiedlicher Tipprichtung verwenden.",
    "noNeed": "Es ist möglich, starke Passwörter zu erstellen, ohne Symbole, Zahlen oder Großbuchstaben zu verwenden.",
    "pwned": "Wenn Sie dieses Passwort an anderer Stelle verwenden, sollten Sie es ändern.",
    "recentYears": "Die jüngsten Jahreszahlen vermeiden.",
    "repeated": "Wort- und Zeichenwiederholungen vermeiden.",
    "reverseWords": "Umgekehrte Schreibweise von gebräuchlichen Wörtern vermeiden.",
    "sequences": "Häufige Zeichenfolgen vermeiden.",
    "useWords": "Mehrere Wörter verwenden, aber allgemeine Phrasen vermeiden."
   },
   "warnings": {
    "common": "Dies ist ein oft verwendetes Passwort.",
    "commonNames": "Vornamen und Nachnamen sind leicht zu erraten.",
    "dates": "Ein Datum ist leicht zu erraten.",
    "extendedRepeat": "Sich wiederholende Zeichenmuster wie \"abcabcabc\" sind leicht zu erraten.",
    "keyPattern": "Kurze Tastaturmuster sind leicht zu erraten.",
    "namesByThemselves": "Einzelne Namen oder Nachnamen sind leicht zu erraten.",
    "pwned": "Ihr Passwort wurde durch eine Datenpanne im Internet offengelegt.",
    "recentYears": "Die jüngsten Jahreszahlen sind leicht zu erraten.",
    "sequences": "Häufige Zeichenfolgen wie \"abc\" sind leicht zu erraten.",
    "similarToCommon": "Dies weist Ähnlichkeit zu anderen oft verwendeten Passwörtern auf.",
    "simpleRepeat": "Sich wiederholende Zeichen wie \"aaa\" sind leicht zu erraten.",
    "straightRow": "Gerade Linien von Tasten auf der Tastatur sind leicht zu erraten.",
    "topHundred": "Dies ist ein häufig verwendetes Passwort.",
    "topTen": "Dies ist ein sehr häufig verwendetes Passwort.",
    "userInputs": "Es sollten keine persönlichen oder Seiten relevanten Daten vorkommen.",
    "wordByItself": "Einzelne Wörter sind leicht zu erraten."
   }
  }
 },
 "userButton": {
  "action__addAccount": "Konto hinzufügen",
  "action__closeUserMenu": "Benutzermenü schließen",
  "action__manageAccount": "Konto verwalten",
  "action__openUserMenu": "Benutzermenü öffnen",
  "action__signOut": "Abmelden",
  "action__signOutAll": "Melden Sie sich von allen Konten ab",
  "label__accountActions": "Kontoaktionen",
  "label__activeSessions": "Aktive Sitzungen",
  "label__userButtonPopover": "Kontopanel"
 },
 "userProfile": {
  "apiKeysPage": {
   "title": "API-Keys"
  },
  "backupCodePage": {
   "actionLabel__copied": "Kopiert!",
   "actionLabel__copy": "Kopiere alle",
   "actionLabel__download": "Laden Sie .txt herunter",
   "actionLabel__print": "Drucken",
   "infoText1": "Wiederherstellungscodes werden für dieses Konto aktiviert.",
   "infoText2": "Halten Sie die Wiederherstellungscodes geheim und bewahren Sie sie sicher auf. Sie können Wiederherstellungscodes neu generieren, wenn Sie vermuten, dass sie kompromittiert wurden.",
   "subtitle__codelist": "Bewahren Sie die Codes sicher auf und halten Sie sie geheim.",
   "successMessage": "Wiederherstellungscodes sind jetzt aktiviert. Sie können eines davon verwenden, um sich bei Ihrem Konto anzumelden, wenn Sie den Zugriff auf Ihr Authentifizierungsgerät verlieren. Jeder Code kann nur einmal verwendet werden.",
   "successSubtitle": "Sie können diese Codes verwenden, um sich bei Ihrem Konto anzumelden, wenn Sie den Zugriff auf Ihr Authentifizierungsgerät verlieren.",
   "title": "Wiederherstellungscode-Verifizierung hinzufügen",
   "title__codelist": "Wiederherstellungscodes"
  },
  "billingPage": {
   "accountCreditsSection": {
    "title": "Kontoguthaben",
    "viewHistory": "Guthabenverlauf anzeigen"
   },
   "creditHistoryPage": {
    "tableHeader__amount": "Betrag",
    "tableHeader__date": "Datum",
    "title": "Guthabenverlauf des Kontos"
   },
   "paymentHistorySection": {
    "empty": "Kein Zahlungsverlauf",
    "notFound": "Zahlungsversuch nicht gefunden",
    "tableHeader__amount": "Betrag",
    "tableHeader__date": "Datum",
    "tableHeader__status": "Status"
   },
   "paymentMethodsSection": {
    "actionLabel__default": "Als Standard festlegen",
    "actionLabel__remove": "Entfernen",
    "add": "Neue Zahlungsmethode hinzufügen",
    "addSubtitle": "Fügen Sie eine neue Zahlungsmethode hinzu.",
    "cancelButton": "Abbrechen",
    "formButtonPrimary__add": "Zahlungsmethode hinzufügen",
    "formButtonPrimary__pay": "{{amount}} bezahlen",
    "payWithTestCardButton": "Mit Test-Kreditkarte bezahlen",
    "removeMethod": {
     "messageLine1": "{{identifier}} wird von diesem Konto entfernt.",
     "messageLine2": "In Zukunft können Sie diese Zahlungsmethode nicht mehr verwenden. Alle laufenden Abonnements, die diese Zahlungsmethode verwenden, werden aufhören zu funktionieren.",
     "successMessage": "{{paymentMethod}} wurde von diesem Konto entfernt.",
     "title": "Zahlungsmethode entfernen"
    },
    "title": "Zahlungsmethoden"
   },
   "start": {
    "headerTitle__payments": "Zahlungen",
    "headerTitle__plans": "Pläne",
    "headerTitle__statements": "Abrechnungen",
    "headerTitle__subscriptions": "Abonnements"
   },
   "statementsSection": {
    "empty": "Keine Abrechnungen verfügbar",
    "itemCaption__paidForPlan": "Bezahlt für {{plan}} {{period}} Plan",
    "itemCaption__payerCredit": "Gutschrift aus dem Kontoguthaben",
    "itemCaption__proratedCredit": "Anteilige Gutschrift für teilweise Nutzung des vorherigen Abonnements",
    "itemCaption__subscribedAndPaidForPlan": "Abonniert und bezahlt für {{plan}} {{period}} Plan",
    "notFound": "Abrechnung nicht gefunden",
    "tableHeader__amount": "Betrag",
    "tableHeader__date": "Datum",
    "title": "Abrechnungen",
    "totalPaid": "Insgesamt bezahlt"
   },
   "subscriptionsListSection": {
    "actionLabel__manageSubscription": "Verwalten",
    "actionLabel__newSubscription": "Plan abonnieren",
    "actionLabel__switchPlan": "Plan wechseln",
    "overview": "Übersicht",
    "tableHeader__edit": "Bearbeiten",
    "tableHeader__plan": "Plan",
    "tableHeader__startDate": "Startdatum",
    "title": "Abonnement"
   },
   "subscriptionsSection": {
    "actionLabel__default": "Verwalten"
   },
   "switchPlansSection": {
    "title": "Plan wechseln"
   },
   "title": "Abrechnung"
  },
  "connectedAccountPage": {
   "formHint": "Wählen Sie einen Anbieter aus, um Ihr Konto zu verbinden.",
   "formHint__noAccounts": "Es sind keine externen Kontoanbieter verfügbar.",
   "removeResource": {
    "messageLine1": "{{identifier}} wird aus diesem Konto entfernt.",
    "messageLine2": "Sie können dieses verbundene Konto nicht mehr verwenden und alle abhängigen Funktionen funktionieren nicht mehr.",
    "successMessage": "{{connectedAccount}} wurde aus Ihrem Konto entfernt.",
    "title": "Verbundenes Konto entfernen"
   },
   "socialButtonsBlockButton": "{{provider|titleize}}-Konto verbinden",
   "successMessage": "Der Anbieter wurde Ihrem Konto hinzugefügt",
   "title": "Verbundenes Konto hinzufügen"
  },
  "deletePage": {
   "actionDescription": "Geben Sie \"Konto löschen\" ein, um fortzufahren.",
   "confirm": "Konto löschen",
   "messageLine1": "Möchten Sie Ihr Konto wirklich löschen? Einige zugehörige Daten können gespeichert bleiben. Um die vollständige Löschung der Daten anzufordern, wenden Sie sich bitte an den Support.",
   "messageLine2": "Diese Aktion ist endgültig und kann nicht rückgängig gemacht werden.",
   "title": "Konto löschen"
  },
  "emailAddressPage": {
   "emailCode": {
    "formHint": "An diese E-Mail-Adresse wird eine E-Mail mit einem Bestätigungscode gesendet.",
    "formSubtitle": "Geben Sie den Bestätigungscode ein, der an {{identifier}} gesendet wird",
    "formTitle": "Bestätigungscode",
    "resendButton": "Code erneut senden",
    "successMessage": "Die E-Mail-Adresse {{identifier}} wurde Ihrem Konto hinzugefügt."
   },
   "emailLink": {
    "formHint": "An diese E-Mail-Adresse wird eine E-Mail mit einem Bestätigungslink gesendet.",
    "formSubtitle": "Klicken Sie auf den Bestätigungslink in der an {{identifier}} gesendeten E-Mail",
    "formTitle": "Bestätigungslink",
    "resendButton": "Link erneut senden",
    "successMessage": "Die E-Mail-Adresse {{identifier}} wurde Ihrem Konto hinzugefügt."
   },
   "enterpriseSSOLink": {
    "formButton": "Klicken Sie zum Anmelden",
    "formSubtitle": "Schließen Sie die Anmeldung mit {{identifier}} ab"
   },
   "formHint": "Sie müssen diese E-Mail-Adresse verifizieren, bevor sie Ihrem Konto hinzugefügt werden kann.",
   "removeResource": {
    "messageLine1": "{{identifier}} wird aus diesem Konto entfernt.",
    "messageLine2": "Sie können sich nicht mehr mit dieser E-Mail-Adresse anmelden.",
    "successMessage": "{{emailAddress}} wurde aus Ihrem Konto entfernt.",
    "title": "E-Mail-Adresse entfernen"
   },
   "title": "E-Mail-Adresse hinzufügen",
   "verifyTitle": "E-Mail Adresse verifizieren"
  },
  "formButtonPrimary__add": "Hinzufügen",
  "formButtonPrimary__continue": "Fortsetzen",
  "formButtonPrimary__finish": "Fertig",
  "formButtonPrimary__remove": "Entfernen",
  "formButtonPrimary__save": "Speichern",
  "formButtonReset": "Zurücksetzen",
  "mfaPage": {
   "formHint": "Wählen Sie eine Methode aus.",
   "title": "Aktivieren Sie Zweifaktor-Authentifizierung"
  },
  "mfaPhoneCodePage": {
   "backButton": "Vorhandene Nummer verwenden",
   "primaryButton__addPhoneNumber": "Fügen Sie eine Telefonnummer hinzu",
   "removeResource": {
    "messageLine1": "{{identifier}} erhält bei der Anmeldung keine Bestätigungscodes mehr.",
    "messageLine2": "Ihr Konto ist möglicherweise nicht so sicher. Sind Sie sich sicher, dass Sie fortfahren möchten?",
    "successMessage": "SMS-Code-Bestätigung in zwei Schritten wurde für {{mfaPhoneCode}} entfernt",
    "title": "Entfernen Sie die Bestätigung in zwei Schritten"
   },
   "subtitle__availablePhoneNumbers": "Wählen Sie eine Telefonnummer aus, um sich für die Bestätigung in zwei Schritten per SMS-Code zu registrieren.",
   "subtitle__unavailablePhoneNumbers": "Es sind keine Telefonnummern verfügbar, um sich für die SMS-Code-Bestätigung in zwei Schritten zu registrieren.",
   "successMessage1": "Wenn Sie sich anmelden, müssen Sie einen Bestätigungscode eingeben, der an diese Telefonnummer gesendet wird.",
   "successMessage2": "Speichern Sie diese Wiederherstellungscodes und bewahren Sie sie an einem sicheren Ort auf. Falls Sie den Zugriff auf Ihr Authentifizierungsgerät verlieren, können Sie sich mit diesen Codes anmelden.",
   "successTitle": "SMS-Code-Bestätigung aktiviert",
   "title": "SMS-Code-Bestätigung hinzufügen"
  },
  "mfaTOTPPage": {
   "authenticatorApp": {
    "buttonAbleToScan__nonPrimary": "Scannen Sie stattdessen den QR-Code",
    "buttonUnableToScan__nonPrimary": "QR-Code kann nicht gescannt werden?",
    "infoText__ableToScan": "Richten Sie eine neue Anmeldemethode in Ihrer Authentifizierungs-App ein und scannen Sie den folgenden QR-Code, um ihn mit Ihrem Konto zu verknüpfen.",
    "infoText__unableToScan": "Richten Sie eine neue Anmeldemethode in Ihrem Authentifikator ein und geben Sie den unten angegebenen Schlüssel ein.",
    "inputLabel__unableToScan1": "Stellen Sie sicher, dass zeitbasierte oder einmalige Passwörter aktiviert sind, und schließen Sie dann die Verknüpfung Ihres Kontos ab.",
    "inputLabel__unableToScan2": "Wenn Ihr Authentifikator TOTP-URIs unterstützt, können Sie alternativ auch die vollständige URI kopieren."
   },
   "removeResource": {
    "messageLine1": "Bei der Anmeldung sind keine Bestätigungscodes von diesem Authentifikator mehr erforderlich.",
    "messageLine2": "Ihr Konto ist möglicherweise nicht mehr so sicher. Sind Sie sich sicher, dass Sie fortfahren wollen?",
    "successMessage": "Die zweistufige Verifizierung über die Authentifizierungs-App wurde entfernt.",
    "title": "Entfernen Sie die Bestätigung in zwei Schritten"
   },
   "successMessage": "Die Bestätigung in zwei Schritten ist jetzt aktiviert. Bei der Anmeldung müssen Sie als zusätzlichen Schritt einen Bestätigungscode von diesem Authentifikator eingeben.",
   "title": "Authentifizierungs-App hinzufügen",
   "verifySubtitle": "Geben Sie den von Ihrem Authentifikator generierten Bestätigungscode ein",
   "verifyTitle": "Bestätigungscode"
  },
  "mobileButton__menu": "Menü",
  "navbar": {
   "account": "Profil",
   "apiKeys": "API-Keys",
   "billing": "Abrechnung",
   "description": "Verwalten Sie Ihre Kontoinformationen.",
   "security": "Sicherheit",
   "title": "Benutzerkonto"
  },
  "passkeyScreen": {
   "removeResource": {
    "messageLine1": "{{name}} wird von diesem Konto entfernt.",
    "title": "Passkey entfernen"
   },
   "subtitle__rename": "Sie können den Namen des Passkeys ändern, um ihn leichter zu finden.",
   "title__rename": "Passkey umbenennen"
  },
  "passwordPage": {
   "checkboxInfoText__signOutOfOtherSessions": "Es wird empfohlen, sich von allen anderen Geräten abzumelden, die möglicherweise Ihr altes Passwort verwendet haben.",
   "readonly": "Ihr Passwort kann derzeit nicht geändert werden, da Sie sich nur über die Enterprise-Verbindung anmelden können.",
   "successMessage__set": "Ihr Passwort wurde festgelegt.",
   "successMessage__signOutOfOtherSessions": "Alle anderen Geräte wurden abgemeldet.",
   "successMessage__update": "Dein Passwort wurde aktualisiert.",
   "title__set": "Passwort festlegen",
   "title__update": "Passwort ändern"
  },
  "phoneNumberPage": {
   "infoText": "An diese Telefonnummer wird eine SMS mit einem Bestätigungslink gesendet.",
   "removeResource": {
    "messageLine1": "{{identifier}} wird aus diesem Konto entfernt.",
    "messageLine2": "Sie können sich nicht mehr mit dieser Telefonnummer anmelden.",
    "successMessage": "{{phoneNumber}} wurde aus Ihrem Konto entfernt.",
    "title": "Telefonnummer entfernen"
   },
   "successMessage": "{{identifier}} wurde Ihrem Konto hinzugefügt.",
   "title": "Telefonnummer hinzufügen",
   "verifySubtitle": "Geben Sie den Bestätigungscode ein, der an {{identifier}} gesendet wurde",
   "verifyTitle": "Telefonnummer verifizieren"
  },
  "plansPage": {
   "title": "Pläne"
  },
  "profilePage": {
   "fileDropAreaHint": "Laden Sie ein JPG-, PNG-, GIF- oder WEBP-Bild hoch, das kleiner als 10 MB ist",
   "imageFormDestructiveActionSubtitle": "Bild entfernen",
   "imageFormSubtitle": "Bild hochladen",
   "imageFormTitle": "Profilbild",
   "readonly": "Ihre Profilinformationen wurden durch Ihr Unternehmen bereitgestellt und können nicht bearbeitet werden.",
   "successMessage": "Ihr Profil wurde aktualisiert.",
   "title": "Profil aktualisieren"
  },
  "start": {
   "activeDevicesSection": {
    "destructiveAction": "Vom Gerät abmelden",
    "title": "Aktive Geräte"
   },
   "connectedAccountsSection": {
    "actionLabel__connectionFailed": "Versuchen Sie es nochmal",
    "actionLabel__reauthorize": "Jetzt autorisieren",
    "destructiveActionTitle": "Entfernen",
    "primaryButton": "Konto verbinden",
    "subtitle__disconnected": "Ihr Konto ist derzeit getrennt. Bitte verbinden Sie es erneut.",
    "subtitle__reauthorize": "Die erforderlichen Berechtigungen wurden aktualisiert, wodurch Ihre Funktionalität möglicherweise eingeschränkt ist. Bitte autorisieren Sie diese Anwendung erneut, um Probleme zu vermeiden.",
    "title": "Verbundene Konten"
   },
   "dangerSection": {
    "deleteAccountButton": "Konto löschen",
    "title": "Achtung"
   },
   "emailAddressesSection": {
    "destructiveAction": "E-Mail-Adresse entfernen",
    "detailsAction__nonPrimary": "Als primär festlegen",
    "detailsAction__primary": "Verifizierung abschließen",
    "detailsAction__unverified": "Verifizierung abschließen",
    "primaryButton": "Fügen Sie eine E-Mail-Adresse hinzu",
    "title": "E-Mail-Adressen"
   },
   "enterpriseAccountsSection": {
    "primaryButton": "Konto verbinden",
    "title": "Unternehmens-Konten"
   },
   "headerTitle__account": "Konto",
   "headerTitle__security": "Sicherheit",
   "mfaSection": {
    "backupCodes": {
     "actionLabel__regenerate": "Codes neu generieren",
     "headerTitle": "Wiederherstellungscodes",
     "subtitle__regenerate": "Generieren Sie einen neuen Satz sicherer Wiederherstellungscodes. Alte Wiederherstellungscodes werden gelöscht und können nicht mehr verwendet werden.",
     "title__regenerate": "Wiederherstellungscodes neu generieren"
    },
    "phoneCode": {
     "actionLabel__setDefault": "Als Standard einstellen",
     "destructiveActionLabel": "Telefonnummer entfernen"
    },
    "primaryButton": "Aktivieren Sie die Zweifaktor-Authentifizierung",
    "title": "Zweifaktor-Authentifizierung",
    "totp": {
     "destructiveActionTitle": "Entfernen",
     "headerTitle": "Authentifizierungs-App"
    }
   },
   "passkeysSection": {
    "menuAction__destructive": "Entfernen",
    "menuAction__rename": "Umbenennen",
    "primaryButton": "Passkey hinzufügen",
    "title": "Passkeys"
   },
   "passwordSection": {
    "primaryButton__setPassword": "Passwort festlegen",
    "primaryButton__updatePassword": "Passwort ändern",
    "title": "Passwort"
   },
   "phoneNumbersSection": {
    "destructiveAction": "Telefonnummer entfernen",
    "detailsAction__nonPrimary": "Als primär festlegen",
    "detailsAction__primary": "Verifizierung abschließen",
    "detailsAction__unverified": "Verifizierung abschließen",
    "primaryButton": "Fügen Sie eine Telefonnummer hinzu",
    "title": "Telefonnummern"
   },
   "profileSection": {
    "primaryButton": "Profil bearbeiten",
    "title": "Profil"
   },
   "usernameSection": {
    "primaryButton__setUsername": "Benutzernamen festlegen",
    "primaryButton__updateUsername": "Benutzernamen ändern",
    "title": "Nutzername"
   },
   "web3WalletsSection": {
    "destructiveAction": "Wallet entfernen",
    "detailsAction__nonPrimary": "Als primär festlegen",
    "primaryButton": "Web3-Wallets",
    "title": "Web3-Wallets",
    "web3SelectSolanaWalletScreen": {
     "subtitle": "Wählen Sie eine Solana-Wallet aus, um sie mit Ihrem Konto zu verbinden.",
     "title": "Solana-Wallet hinzufügen"
    }
   }
  },
  "usernamePage": {
   "successMessage": "Ihr Benutzername wurde aktualisiert.",
   "title__set": "Benutzernamen aktualisieren",
   "title__update": "Benutzernamen aktualisieren"
  },
  "web3WalletPage": {
   "removeResource": {
    "messageLine1": "{{identifier}} wird aus diesem Konto entfernt.",
    "messageLine2": "Sie können sich nicht mehr mit diesem Web3-Wallet anmelden.",
    "successMessage": "{{web3Wallet}} wurde aus Ihrem Konto entfernt.",
    "title": "Entfernen Sie das Web3-Wallet"
   },
   "subtitle__availableWallets": "Wählen Sie ein Web3-Wallet aus, um sich mit Ihrem Konto zu verbinden.",
   "subtitle__unavailableWallets": "Es sind keine Web3-Wallets verfügbar.",
   "successMessage": "Die Brieftasche wurde Ihrem Konto hinzugefügt.",
   "title": "Web3-Wallet hinzufügen",
   "web3WalletButtonsBlockButton": "{{provider|titleize}}"
  }
 },
 "web3SolanaWalletButtons": {
  "connect": "Mit {{walletName}} verbinden",
  "continue": "Weiter mit {{walletName}}",
  "noneAvailable": "Keine Solana-Web3-Wallets erkannt. Bitte installieren Sie eine Web3-unterstützte {{ solanaWalletsLink || link(\"wallet extension\") }}."
 }
};

export const clerk: LocalizationResource = account;
