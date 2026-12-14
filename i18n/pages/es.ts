import type { LocalizationResource } from "@clerk/nextjs/types";

export { default as messages } from "@/messages/es.json";

const account = {
 "locale": "es-ES",
 "actionBlocked": {
  "subtitle": "Por su seguridad, no se pudo completar esta solicitud.",
  "title": "No pudimos completar esta solicitud",
  "traceIdLabel": "Referencia"
 },
 "backButton": "Atrás",
 "badge__activePlan": "Activo",
 "badge__banned": "Bloqueado",
 "badge__canceledEndsAt": "Cancelado, termina el {{ date | shortDate('es-ES') }}",
 "badge__currentPlan": "Plan actual",
 "badge__default": "Por defecto",
 "badge__deprovisioned": "Acceso retirado",
 "badge__endsAt": "Termina el {{ date | shortDate('es-ES') }}",
 "badge__expired": "Caducado",
 "badge__freeTrial": "Prueba gratuita",
 "badge__otherImpersonatorDevice": "Otro dispositivo de imitación",
 "badge__pastDueAt": "Pago vencido desde el {{ date | shortDate('es-ES') }}",
 "badge__pastDuePlan": "Pago vencido",
 "badge__primary": "Primario",
 "badge__renewsAt": "Se renueva el {{ date | shortDate('es-ES') }}",
 "badge__requiresAction": "Requiere acción",
 "badge__startsAt": "Empieza el {{ date | shortDate('es-ES') }}",
 "badge__thisDevice": "Este dispositivo",
 "badge__trialEndsAt": "La prueba termina el {{ date | shortDate('es-ES') }}",
 "badge__unverified": "No confirmado",
 "badge__upcomingPlan": "Próximo",
 "badge__userDevice": "Dispositivo de usuario",
 "badge__you": "Usted",
 "createOrganization": {
  "formButtonSubmit": "Crear organización",
  "invitePage": {
   "formButtonReset": "Saltar"
  },
  "title": "Crear organización"
 },
 "dates": {
  "lastDay": "Ayer a las {{ date | timeString('es-ES') }}",
  "next6Days": "{{ date | weekday('es-ES','long') }} a las {{ date | timeString('es-ES') }}",
  "nextDay": "Mañana a las {{ date | timeString('es-ES') }}",
  "numeric": "{{ date | numeric('es-ES') }}",
  "previous6Days": "Último {{ date | weekday('es-ES','long') }} en {{ date | timeString('es-ES') }}",
  "sameDay": "Hoy a las {{ date | timeString('es-ES') }}"
 },
 "dividerText": "o",
 "footerActionLink__alternativePhoneCodeProvider": "Enviar código por SMS",
 "footerActionLink__useAnotherMethod": "Usar otro método",
 "footerPageLink__help": "Ayuda",
 "footerPageLink__privacy": "Privacidad",
 "footerPageLink__terms": "Términos",
 "formButtonPrimary": "Continuar",
 "formButtonPrimary__verify": "Verificar",
 "formFieldAction__forgotPassword": "Has olvidado tu contraseña?",
 "formFieldAction__hidePassword": "Ocultar contraseña",
 "formFieldAction__showPassword": "Mostrar contraseña",
 "formFieldError__matchingPasswords": "Las contraseñas coinciden.",
 "formFieldError__notMatchingPasswords": "Las contraseñas no coinciden.",
 "formFieldError__verificationLinkExpired": "El enlace de verificación ha expirado. Por favor solicite uno nuevo.",
 "formFieldHintText__optional": "Opcional",
 "formFieldHintText__slug": "Un slug es un ID legible que debe ser único. Es comúnmente usado en URLs.",
 "formFieldInputPlaceholder__apiKeyDescription": "Explique por qué genera esta clave",
 "formFieldInputPlaceholder__apiKeyExpirationDate": "Seleccione una fecha",
 "formFieldInputPlaceholder__apiKeyName": "Escriba el nombre de su clave secreta",
 "formFieldInputPlaceholder__backupCode": "Ingrese su código de respaldo",
 "formFieldInputPlaceholder__confirmDeletionUserAccount": "Eliminar cuenta",
 "formFieldInputPlaceholder__emailAddress": "Ingrese su dirección de correo electrónico",
 "formFieldInputPlaceholder__emailAddress_username": "Ingrese su correo electrónico o nombre de usuario",
 "formFieldInputPlaceholder__emailAddresses": "Ingrese o pegue una o más direcciones de correo electrónico, separadas por espacios o comas",
 "formFieldInputPlaceholder__firstName": "Ingrese su nombre",
 "formFieldInputPlaceholder__lastName": "Ingrese su apellido",
 "formFieldInputPlaceholder__organizationDomain": "Ingrese el dominio de la organización",
 "formFieldInputPlaceholder__organizationDomainEmailAddress": "Ingrese un correo electrónico del dominio",
 "formFieldInputPlaceholder__organizationName": "Ingrese el nombre de la organización",
 "formFieldInputPlaceholder__organizationSlug": "Ingrese un slug único para la organización",
 "formFieldInputPlaceholder__password": "Ingrese su contraseña",
 "formFieldInputPlaceholder__phoneNumber": "Ingrese su número telefónico",
 "formFieldInputPlaceholder__signUpPassword": "Cree una contraseña",
 "formFieldInputPlaceholder__username": "Ingrese su nombre de usuario",
 "formFieldInput__emailAddress_format": "Formato de ejemplo: name@example.com",
 "formFieldLabel__apiKey": "Clave API",
 "formFieldLabel__apiKeyDescription": "Descripción",
 "formFieldLabel__apiKeyExpiration": "Expiración",
 "formFieldLabel__apiKeyName": "Nombre de clave secreta",
 "formFieldLabel__automaticInvitations": "Activar invitaciones automáticas para este dominio",
 "formFieldLabel__backupCode": "Código de respaldo",
 "formFieldLabel__confirmDeletion": "Confirmación",
 "formFieldLabel__confirmPassword": "Confirme la contraseña",
 "formFieldLabel__currentPassword": "Contraseña actual",
 "formFieldLabel__emailAddress": "Correo electrónico",
 "formFieldLabel__emailAddress_username": "Correo electrónico o nombre de usuario",
 "formFieldLabel__emailAddresses": "Direcciones de correo",
 "formFieldLabel__firstName": "Nombre",
 "formFieldLabel__lastName": "Apellido",
 "formFieldLabel__newPassword": "Nueva contraseña",
 "formFieldLabel__organizationDomain": "Dominio",
 "formFieldLabel__organizationDomainDeletePending": "Borrar invitaciones y sugerencias pendientes",
 "formFieldLabel__organizationDomainEmailAddress": "Correo de verificación",
 "formFieldLabel__organizationDomainEmailAddressDescription": "Ingrese una dirección de correo electrónico bajo este dominio para recibir un código y verificarlo.",
 "formFieldLabel__organizationName": "Nombre de la Organización",
 "formFieldLabel__organizationSlug": "Slug",
 "formFieldLabel__passkeyName": "Nombre de la clave de acceso",
 "formFieldLabel__password": "Contraseña",
 "formFieldLabel__phoneNumber": "Número telefónico",
 "formFieldLabel__role": "Rol",
 "formFieldLabel__signOutOfOtherSessions": "Cerrar sesión en todos los demás dispositivos",
 "formFieldLabel__username": "Nombre de usuario",
 "identityPreviewEditButton__emailAddress": "Editar correo electrónico",
 "identityPreviewEditButton__identifier": "Editar identificador",
 "identityPreviewEditButton__phoneNumber": "Editar número de teléfono",
 "lastAuthenticationStrategy": "Último uso",
 "maintenanceMode": "Modo de mantenimiento",
 "membershipRole__admin": "Administrador",
 "membershipRole__basicMember": "Miembro",
 "membershipRole__guestMember": "Invitado",
 "paginationButton__next": "Próximo",
 "paginationButton__previous": "Previo",
 "paginationRowText__displaying": "Mostrando",
 "paginationRowText__of": "de",
 "reverification": {
  "alternativeMethods": {
   "actionLink": "Probar otro método",
   "actionText": "¿No tienes acceso a este método? Prueba otra opción.",
   "blockButton__backupCode": "Usar código de respaldo",
   "blockButton__emailCode": "Usar código de correo electrónico",
   "blockButton__passkey": "Use su clave de acceso",
   "blockButton__password": "Usar contraseña",
   "blockButton__phoneCode": "Usar código de teléfono",
   "blockButton__totp": "Usar verificación TOTP",
   "getHelp": {
    "blockButton__emailSupport": "Contactar soporte por correo electrónico",
    "content": "Si no puedes verificar tu identidad con los métodos anteriores, comunícate con nuestro equipo de soporte.",
    "title": "Necesitas ayuda con la verificación?"
   },
   "subtitle": "Selecciona uno de los métodos disponibles para verificar tu identidad.",
   "title": "Reverificación de identidad"
  },
  "backupCodeMfa": {
   "subtitle": "Introduce tu código de respaldo para continuar con el acceso.",
   "title": "Verificación por código de respaldo"
  },
  "emailCode": {
   "formTitle": "Ingresa el código que hemos enviado a tu correo electrónico.",
   "resendButton": "Reenviar código",
   "subtitle": "Revisa tu bandeja de entrada para el código de verificación.",
   "title": "Verificación por correo electrónico"
  },
  "noAvailableMethods": {
   "message": "Lo sentimos, no tienes ningún método de verificación disponible. Contacta con soporte.",
   "subtitle": "No se encontraron métodos alternativos disponibles.",
   "title": "Métodos de verificación no disponibles"
  },
  "passkey": {
   "blockButton__passkey": "Use su clave de acceso",
   "subtitle": "Usar su clave de acceso confirma su identidad. Su dispositivo puede pedirle la huella digital, el rostro o el bloqueo de pantalla.",
   "title": "Use su clave de acceso"
  },
  "password": {
   "actionLink": "¿Olvidaste tu contraseña? Recupérala aquí.",
   "subtitle": "Usa tu contraseña para verificar tu identidad.",
   "title": "Verificación por contraseña"
  },
  "phoneCode": {
   "formTitle": "Introduce el código enviado a tu teléfono.",
   "resendButton": "Reenviar código",
   "subtitle": "Recibirás un código SMS para verificar tu identidad.",
   "title": "Verificación por teléfono"
  },
  "phoneCodeMfa": {
   "formTitle": "Código de verificación de 2 pasos",
   "resendButton": "Reenviar código",
   "subtitle": "Introduce el código de verificación de dos factores enviado a tu teléfono.",
   "title": "Verificación por teléfono (2FA)"
  },
  "totpMfa": {
   "formTitle": "Código TOTP",
   "subtitle": "Introduce el código de autenticación TOTP para completar la verificación.",
   "title": "Verificación por TOTP (2FA)"
  }
 },
 "searchInput": {
  "action__clear": "Borrar búsqueda"
 },
 "signIn": {
  "accountSwitcher": {
   "action__addAccount": "Añadir cuenta",
   "action__signOutAll": "Cerrar sesión de todas las cuentas",
   "subtitle": "Seleccione la cuenta con la que desea continuar.",
   "title": "Elija una cuenta"
  },
  "alternativeMethods": {
   "actionLink": "Consigue ayuda",
   "actionText": "¿No tienes ninguno de estos?",
   "blockButton__backupCode": "Usa un código de respaldo",
   "blockButton__emailCode": "Enviar código a {{identifier}}",
   "blockButton__emailLink": "Enviar enlace a {{identifier}}",
   "blockButton__passkey": "Usar llave de acceso",
   "blockButton__password": "Entra con tu contraseña",
   "blockButton__phoneCode": "Enviar código a {{identifier}}",
   "blockButton__totp": "Usa tu aplicación de autenticación",
   "getHelp": {
    "blockButton__emailSupport": "Soporte de correo electrónico",
    "content": "Si tiene dificultades para iniciar sesión en su cuenta, envíenos un correo electrónico y trabajaremos con usted para restablecer el acceso lo antes posible.",
    "title": "Consigue ayuda"
   },
   "subtitle": "¿Tienes problemas? Puedes usar cualquiera de estos métodos para iniciar sesión.",
   "title": "Usa otro método"
  },
  "alternativePhoneCodeProvider": {
   "formTitle": "Código de verificación",
   "resendButton": "¿No recibió un código? Reenviar",
   "subtitle": "para continuar en Openscholar",
   "title": "Revise su {{provider}}"
  },
  "backupCodeMfa": {
   "subtitle": "para continuar a Openscholar",
   "title": "Introduce un código de seguridad"
  },
  "emailCode": {
   "formTitle": "Código de verificación",
   "resendButton": "Reenviar código",
   "subtitle": "para continuar a Openscholar",
   "title": "Revise su correo electrónico"
  },
  "emailCodeMfa": {
   "formTitle": "Revise su correo electrónico",
   "resendButton": "¿No recibió un código? Reenviar",
   "subtitle": "para continuar a Openscholar",
   "title": "Revise su correo electrónico"
  },
  "emailLink": {
   "clientMismatch": {
    "subtitle": "El cliente no coincide con el solicitado. Por favor, intente de nuevo.",
    "title": "Error de cliente no coincidente"
   },
   "expired": {
    "subtitle": "Regrese a la pestaña original para continuar.",
    "title": "Este enlace de verificación ha expirado"
   },
   "failed": {
    "subtitle": "Regrese a la pestaña original para continuar.",
    "title": "Este enlace de verificación es inválido"
   },
   "formSubtitle": "Utilice el enlace de verificación enviado a su correo electrónico",
   "formTitle": "Enlace de verificación",
   "loading": {
    "subtitle": "Serás redirigido pronto",
    "title": "Iniciando sesión..."
   },
   "resendButton": "Reenviar enlace",
   "subtitle": "para continuar a Openscholar",
   "title": "Revise su correo electrónico",
   "unusedTab": {
    "title": "Puede cerrar esta pestaña"
   },
   "verified": {
    "subtitle": "Serás redirigido pronto",
    "title": "Inició sesión con éxito"
   },
   "verifiedSwitchTab": {
    "subtitle": "Regrese a la pestaña original para continuar",
    "subtitleNewTab": "Regrese a la pestaña recién abierta para continuar",
    "titleNewTab": "Inició sesión en otra pestaña"
   },
   "verifiedTransferable": {
    "subtitle": "Vuelva a la pestaña original para continuar",
    "title": "Correo electrónico verificado"
   }
  },
  "emailLinkMfa": {
   "formSubtitle": "Utiliza el enlace de verificación enviado a tu correo electrónico",
   "resendButton": "¿No recibiste el enlace? Reenviar",
   "subtitle": "para continuar a Openscholar",
   "title": "Revisa tu correo electrónico"
  },
  "enterpriseConnections": {
   "subtitle": "Seleccione una cuenta empresarial para continuar.",
   "title": "Elija una cuenta"
  },
  "enterpriseSSO": {
   "formButtonPrimary": "Continuar con SSO"
  },
  "forgotPassword": {
   "formTitle": "Código de restablecimiento de contraseña",
   "resendButton": "¿No recibiste un código? Reenviar",
   "subtitle": "para restablecer tu contraseña",
   "subtitle_email": "Primero, introduce el código enviado a tu correo electrónico",
   "subtitle_phone": "Primero, introduce el código enviado a tu teléfono",
   "title": "Restablecer contraseña"
  },
  "forgotPasswordAlternativeMethods": {
   "blockButton__resetPassword": "Restablecer tu contraseña",
   "label__alternativeMethods": "O, inicia sesión con otro método",
   "title": "¿Olvidaste tu contraseña?"
  },
  "newDeviceVerificationNotice": "Estás iniciando sesión desde un dispositivo nuevo. Estamos pidiendo verificación para mantener tu cuenta segura.",
  "noAvailableMethods": {
   "message": "No se puede continuar con el inicio de sesión. No hay ningún factor de autenticación disponible.",
   "subtitle": "Ocurrió un error",
   "title": "No puedo iniciar sesión"
  },
  "passkey": {
   "subtitle": "Use su clave de acceso para continuar con la autenticación.",
   "title": "Clave de acceso"
  },
  "password": {
   "actionLink": "Usa otro método",
   "subtitle": "para continuar a Openscholar",
   "title": "Introduzca su contraseña"
  },
  "passwordCompromised": {
   "title": "Contraseña comprometida"
  },
  "passwordPwned": {
   "title": "Tu contraseña ha sido comprometida"
  },
  "passwordUntrusted": {
   "title": "Contraseña no confiable"
  },
  "phoneCode": {
   "formTitle": "Código de verificación",
   "resendButton": "Reenviar código",
   "subtitle": "para continuar a Openscholar",
   "title": "Revisa tu teléfono"
  },
  "phoneCodeMfa": {
   "formTitle": "Código de verificación",
   "resendButton": "Reenviar código",
   "subtitle": "Introduce el código enviado a tu teléfono para continuar.",
   "title": "Revisa tu teléfono"
  },
  "protectCheck": {
   "loading": "Cargando…",
   "retryButton": "Intentar de nuevo",
   "subtitle": "Espere mientras verificamos su solicitud.",
   "title": "Verificando su solicitud"
  },
  "resetPassword": {
   "formButtonPrimary": "Restablecer Contraseña",
   "requiredMessage": "Por razones de seguridad, se requiere restablecer su contraseña.",
   "successMessage": "Tu contraseña ha sido cambiada exitosamente. Iniciando sesión, por favor espera un momento.",
   "title": "Establecer nueva contraseña"
  },
  "resetPasswordMfa": {
   "detailsLabel": "Necesitamos verificar tu identidad antes de restablecer tu contraseña."
  },
  "ssoBypass": {
   "actionLink": "¿No puede usar SSO?",
   "code": {
    "resendButton": "¿No recibió un código? Reenviar",
    "subtitle": "para continuar en Openscholar",
    "title": "Revise su correo electrónico"
   },
   "notice": "Su organización requiere inicio de sesión único. Si continúa sin él, quedará registrado."
  },
  "start": {
   "actionLink": "Regístrese",
   "actionLink__join_waitlist": "Únase a la lista de espera",
   "actionLink__use_email": "Usar correo electrónico",
   "actionLink__use_email_username": "Usar correo electrónico o nombre de usuario",
   "actionLink__use_passkey": "Usar una clave de acceso",
   "actionLink__use_phone": "Usar teléfono",
   "actionLink__use_username": "Usar nombre de usuario",
   "actionText": "¿No tienes cuenta?",
   "actionText__join_waitlist": "¿Te gustaría unirte a la lista de espera?",
   "alternativePhoneCodeProvider": {
    "actionLink": "Usar otro método",
    "label": "Número de teléfono de {{provider}}",
    "subtitle": "Escriba su número de teléfono para recibir un código de verificación en {{provider}}.",
    "title": "Inicie sesión en Openscholar con {{provider}}"
   },
   "subtitle": "Inicie sesión para acceder a sus búsquedas, biblioteca y cribados.",
   "title": "Entrar",
   "titleCombined": "Continuar en Openscholar",
   "subtitleCombined": "Inicie sesión para acceder a sus búsquedas, biblioteca y cribados."
  },
  "totpMfa": {
   "formTitle": "Código de verificación",
   "subtitle": "Introduce el código que te enviamos a tu dispositivo",
   "title": "Verificación de dos pasos"
  },
  "web3Solana": {
   "subtitle": "Selecciona una cartera abajo para iniciar sesión",
   "title": "Iniciar sesión con Solana"
  }
 },
 "signInEnterPasswordTitle": "Ingresa tu contraseña",
 "signUp": {
  "alternativePhoneCodeProvider": {
   "resendButton": "¿No recibió un código? Reenviar",
   "subtitle": "Escriba el código de verificación enviado a su {{provider}}",
   "title": "Verifique su {{provider}}"
  },
  "continue": {
   "actionLink": "Entrar",
   "actionText": "¿Tiene una cuenta?",
   "subtitle": "para continuar a Openscholar",
   "title": "Rellene los campos que faltan"
  },
  "emailCode": {
   "formSubtitle": "Introduzca el código de verificación enviado a su correo electrónico",
   "formTitle": "Código de verificación",
   "resendButton": "Re-enviar código",
   "subtitle": "para continuar a Openscholar",
   "title": "Verifique su correo electrónico"
  },
  "emailLink": {
   "clientMismatch": {
    "subtitle": "Parece que no estás usando el dispositivo correcto para verificar tu cuenta.",
    "title": "Error de dispositivo"
   },
   "formSubtitle": "Utilice el enlace de verificación enviado a su dirección de correo electrónico",
   "formTitle": "Enlace de verificación",
   "loading": {
    "title": "Registrando..."
   },
   "resendButton": "Reenviar enlace",
   "subtitle": "para continuar a Openscholar",
   "title": "Verifica tu correo electrónico",
   "verified": {
    "title": "Registrado con éxito"
   },
   "verifiedSwitchTab": {
    "subtitle": "Regrese a la pestaña recién abierta para continuar",
    "subtitleNewTab": "Volver a la pestaña anterior para continuar",
    "title": "Correo electrónico verificado con éxito"
   }
  },
  "enterpriseConnections": {
   "subtitle": "Seleccione una cuenta empresarial para continuar.",
   "title": "Elija una cuenta"
  },
  "legalConsent": {
   "checkbox": {
    "label__onlyPrivacyPolicy": "He leído y acepto la Política de Privacidad",
    "label__onlyTermsOfService": "He leído y acepto los Términos de Servicio",
    "label__termsOfServiceAndPrivacyPolicy": "He leído y acepto los {{ termsOfServiceLink || link(\"Términos de Servicio\") }} y la {{ privacyPolicyLink || link(\"Política de Privacidad\") }}"
   },
   "continue": {
    "subtitle": "Al continuar, aceptas las condiciones mencionadas.",
    "title": "Por favor, acepta nuestros términos y políticas para continuar"
   }
  },
  "phoneCode": {
   "formSubtitle": "Introduzca el código de verificación enviado a su número de teléfono",
   "formTitle": "Código de verificación",
   "resendButton": "Re-enviar código",
   "subtitle": "para continuar a Openscholar",
   "title": "Verifique su teléfono"
  },
  "protectCheck": {
   "loading": "Cargando…",
   "retryButton": "Intentar de nuevo",
   "subtitle": "Espere mientras verificamos su solicitud.",
   "title": "Verificando su solicitud"
  },
  "restrictedAccess": {
   "actionLink": "Contáctanos para más información",
   "actionText": "¿Tienes problemas? Obtén ayuda",
   "blockButton__emailSupport": "Soporte por correo electrónico",
   "blockButton__joinWaitlist": "Unirte a la lista de espera",
   "subtitle": "El acceso a esta funcionalidad está restringido en este momento.",
   "subtitleWaitlist": "Te has unido a la lista de espera. Nos pondremos en contacto contigo pronto.",
   "title": "Acceso restringido"
  },
  "start": {
   "actionLink": "Iniciar sesión",
   "actionLink__use_email": "Usar correo electrónico",
   "actionLink__use_phone": "Usar teléfono",
   "actionText": "¿Ya tienes una cuenta?",
   "alternativePhoneCodeProvider": {
    "actionLink": "Usar otro método",
    "label": "Número de teléfono de {{provider}}",
    "subtitle": "Escriba su número de teléfono para recibir un código de verificación en {{provider}}.",
    "title": "Regístrese en Openscholar con {{provider}}"
   },
   "subtitle": "Gratis durante la alfa pública. No se necesita tarjeta.",
   "subtitleCombined": "Gratis durante la alfa pública. No se necesita tarjeta.",
   "title": "Crea tu cuenta",
   "titleCombined": "Crea tu cuenta"
  },
  "web3Solana": {
   "subtitle": "Selecciona una cartera abajo para registrarte",
   "title": "Registrarse con Solana"
  }
 },
 "socialButtonsBlockButton": "Continuar con {{provider|titleize}}",
 "socialButtonsBlockButtonManyInView": "{{provider|titleize}}",
 "unstable__errors": {
  "action_blocked": "No se pudo completar esta acción. Inténtelo de nuevo más tarde o póngase en contacto con el soporte si el problema persiste.",
  "already_a_member_in_organization": "{{email}} ya es miembro de la organización.",
  "api_key_name_already_exists": "Ya existe una clave de API con este nombre.",
  "api_key_usage_exceeded": "Ha alcanzado su límite de uso. Puede quitar el límite si cambia a un plan de pago.",
  "avatar_file_size_exceeded": "El tamaño del archivo supera el límite máximo de 10 MB. Por favor, elija un archivo más pequeño.",
  "avatar_file_type_invalid": "Tipo de archivo no compatible. Por favor, suba una imagen JPG, PNG, GIF o WEBP.",
  "captcha_invalid": "Registro fallido debido a validaciones de seguridad fallidas. Por favor, actualice la página para intentarlo de nuevo o comuníquese con el soporte para más asistencia.",
  "captcha_unavailable": "Registro fallido debido a una validación de bot fallida. Por favor, actualice la página para intentarlo de nuevo o comuníquese con el soporte para más asistencia.",
  "form_code_incorrect": "El código ingresado es incorrecto.",
  "form_email_address_blocked": "Los servicios de correo electrónico temporal no están soportados. Por favor, use su dirección de correo electrónico regular para crear una cuenta.",
  "form_identifier_exists__email_address": "Ya existe una cuenta con esta dirección de correo electrónico.",
  "form_identifier_not_found": "No se ha encontrado ninguna cuenta con este identificador.",
  "form_new_password_matches_current": "La nueva contraseña no puede ser igual a la contraseña actual.",
  "form_param_format_invalid": "Formato de parámetro inválido.",
  "form_param_format_invalid__email_address": "La dirección de correo electrónico debe ser una dirección de correo electrónico válida.",
  "form_param_nil": "Este campo es obligatorio.",
  "form_password_incorrect": "Contraseña incorrecta.",
  "form_password_length_too_short": "La contraseña es demasiado corta.",
  "form_password_matches_identifier": "La contraseña no puede coincidir con su correo electrónico, número de teléfono o nombre de usuario. Por la seguridad de su cuenta, use una contraseña diferente.",
  "form_password_not_strong_enough": "Tu contraseña no es lo suficientemente fuerte.",
  "form_password_or_identifier_incorrect": "La contraseña o la dirección de correo electrónico es incorrecta. Inténtalo de nuevo o usa otro método.",
  "form_password_pwned": "Tu contraseña ha sido comprometida en una violación de seguridad.",
  "form_password_pwned__sign_in": "La contraseña ya está en uso en otro servicio.",
  "form_password_untrusted__sign_in": "Es posible que su contraseña esté comprometida. Para proteger su cuenta, continúe con otro método de inicio de sesión. Deberá restablecer su contraseña después de iniciar sesión.",
  "form_password_validation_failed": "La validación de la contraseña falló.",
  "form_username_invalid_length": "El nombre de usuario debe tener entre 3 y 20 caracteres.",
  "form_username_needs_non_number_char": "Tu nombre de usuario debe contener al menos un carácter no numérico.",
  "identification_deletion_failed": "No puedes eliminar tu última identificación.",
  "insufficient_seats_change_plan": "Su organización no tiene suficientes puestos para invitar al número de miembros que desea. Cambie a un plan que admita el número de miembros que intenta invitar.",
  "insufficient_seats_contact_support": "Su organización no tiene suficientes puestos para invitar al número de miembros que desea. Póngase en contacto con el soporte.",
  "not_allowed_access": "La dirección de correo electrónico o el número de teléfono no está permitido para registrarse. Esto puede deberse al uso de '+', '=', '#' o '.' en tu dirección de correo electrónico, el uso de un dominio conectado a un servicio de correo electrónico temporal o la exclusión explícita. Si cree que se trata de un error, póngase en contacto con el soporte.",
  "oauth_access_denied": "No concedió acceso a su cuenta.",
  "organization_membership_quota_exceeded": "Has alcanzado tu límite de miembros de la organización, incluyendo invitaciones pendientes.",
  "organization_not_found_or_unauthorized": "Ya no es miembro de esta organización. Elija o cree otra.",
  "organization_not_found_or_unauthorized_with_create_organization_disabled": "Ya no es miembro de esta organización. Elija otra.",
  "passkey_already_exists": "Ya existe una clave de acceso.",
  "passkey_not_supported": "Las claves de acceso no son compatibles.",
  "passkey_pa_not_supported": "La clave de acceso no es compatible con la autenticación de dispositivos.",
  "passkey_registration_cancelled": "El registro de la clave de acceso fue cancelado.",
  "passkey_retrieval_cancelled": "La recuperación de la clave de acceso fue cancelada.",
  "passwordComplexity": {
   "maximumLength": "Menos de {{length}} caracteres",
   "minimumLength": "{{length}} caracteres o más",
   "requireLowercase": "Al menos una letra minúscula",
   "requireNumbers": "Al menos un número",
   "requireSpecialCharacter": "Al menos un carácter especial",
   "requireUppercase": "Al menos una letra mayúscula",
   "sentencePrefix": "Tu contraseña debe contener:"
  },
  "protect_check_execution_failed": "La verificación no se completó. Inténtelo de nuevo.",
  "protect_check_invalid_script": "No se pudo cargar la verificación. Póngase en contacto con el soporte si el problema persiste.",
  "protect_check_invalid_sdk_url": "La verificación no pudo iniciarse. Póngase en contacto con el soporte.",
  "protect_check_required": "Este inicio de sesión necesita un paso de verificación adicional que no se puede mostrar aquí. Inténtelo de nuevo o use otro método de inicio de sesión.",
  "protect_check_script_load_failed": "No se pudo cargar la verificación. Puede deberse a un problema de red o a una Política de seguridad de contenido que bloquea el script de verificación. Inténtelo de nuevo o póngase en contacto con el soporte.",
  "protect_check_timed_out": "La verificación no se completó a tiempo. Inténtelo de nuevo.",
  "protect_check_unsupported_environment": "La verificación no es compatible con este entorno. Continúe en un navegador estándar o póngase en contacto con el soporte.",
  "session_exists": "Ya has iniciado sesión",
  "sso_bypass_domain_not_served": "No se pudo añadir este miembro porque su correo electrónico no está cubierto por ninguna conexión.",
  "ticket_expired_code": "Este enlace ha caducado. Empiece de nuevo o solicite un enlace nuevo.",
  "ticket_invalid_code": "Este enlace ya no es válido o ya se ha usado. Empiece de nuevo o solicite un enlace nuevo.",
  "too_many_requests": "Demasiadas solicitudes. Inténtalo de nuevo en un momento.",
  "too_many_unverified_identifications": "Hay demasiadas verificaciones pendientes en esta cuenta. Quite una dirección de correo electrónico, un número de teléfono o una billetera sin verificar que ya no necesite, o espere unos minutos a que caduque una configuración de clave de acceso incompleta, y vuelva a intentarlo.",
  "verification_expired": "Esta verificación ha caducado. Inténtalo de nuevo.",
  "verification_failed": "Demasiados intentos fallidos. Inténtalo de nuevo con el mismo método u otro.",
  "web3_missing_identifier": "No se encuentra la extensión de billetera Web3. Instale una para continuar.",
  "web3_signature_request_rejected": "Has rechazado la solicitud de firma. Inténtalo de nuevo para continuar.",
  "web3_solana_signature_generation_failed": "Se produjo un error al generar la firma. Inténtalo de nuevo para continuar.",
  "zxcvbn": {
   "couldBeStronger": "Su contraseña sirve, pero podría ser más segura. Pruebe a añadir más caracteres.",
   "goodPassword": "Su contraseña cumple todos los requisitos necesarios.",
   "notEnough": "Su contraseña no es lo bastante segura.",
   "suggestions": {
    "allUppercase": "Ponga en mayúscula algunas letras, pero no todas.",
    "anotherWord": "Añada más palabras que sean menos comunes.",
    "associatedYears": "Evite los años que estén relacionados con usted.",
    "capitalization": "Ponga en mayúscula más de la primera letra.",
    "dates": "Evite fechas y años que estén relacionados con usted.",
    "l33t": "Evite sustituciones de letras previsibles, como “@” por “a”.",
    "longerKeyboardPattern": "Use patrones de teclado más largos y cambie varias veces la dirección al escribir.",
    "noNeed": "Puede crear contraseñas seguras sin usar símbolos, números ni letras mayúsculas.",
    "pwned": "Si usa esta contraseña en otro sitio, debería cambiarla.",
    "recentYears": "Evite los años recientes.",
    "repeated": "Evite palabras y caracteres repetidos.",
    "reverseWords": "Evite las palabras comunes escritas al revés.",
    "sequences": "Evite las secuencias de caracteres comunes.",
    "useWords": "Use varias palabras, pero evite las frases comunes."
   },
   "warnings": {
    "common": "Es una contraseña de uso común.",
    "commonNames": "Los nombres y apellidos comunes son fáciles de adivinar.",
    "dates": "Las fechas son fáciles de adivinar.",
    "extendedRepeat": "Los patrones de caracteres repetidos, como \"abcabcabc\", son fáciles de adivinar.",
    "keyPattern": "Los patrones cortos del teclado son fáciles de adivinar.",
    "namesByThemselves": "Los nombres o apellidos sueltos son fáciles de adivinar.",
    "pwned": "Su contraseña quedó expuesta en una filtración de datos de Internet.",
    "recentYears": "Los años recientes son fáciles de adivinar.",
    "sequences": "Las secuencias de caracteres comunes, como \"abc\", son fáciles de adivinar.",
    "similarToCommon": "Es parecida a una contraseña de uso común.",
    "simpleRepeat": "Los caracteres repetidos, como \"aaa\", son fáciles de adivinar.",
    "straightRow": "Las filas de teclas seguidas del teclado son fáciles de adivinar.",
    "topHundred": "Es una contraseña de uso frecuente.",
    "topTen": "Es una de las contraseñas más usadas.",
    "userInputs": "No debe contener datos personales ni datos relacionados con la página.",
    "wordByItself": "Las palabras sueltas son fáciles de adivinar."
   }
  }
 },
 "userButton": {
  "action__addAccount": "Añadir cuenta",
  "action__closeUserMenu": "Cerrar menú de usuario",
  "action__manageAccount": "Administrar cuenta",
  "action__openUserMenu": "Abrir menú de usuario",
  "action__signOut": "Cerrar sesión",
  "action__signOutAll": "Salir de todas las cuentas",
  "label__accountActions": "Acciones de cuenta",
  "label__activeSessions": "Sesiones activas",
  "label__userButtonPopover": "Panel de cuenta"
 },
 "userProfile": {
  "apiKeysPage": {
   "title": "Claves de API"
  },
  "backupCodePage": {
   "actionLabel__copied": "¡Copiado!",
   "actionLabel__copy": "Copiar todo",
   "actionLabel__download": "Descargar .txt",
   "actionLabel__print": "Imprimir",
   "infoText1": "Se habilitarán códigos de respaldo para esta cuenta.",
   "infoText2": "Mantenga los códigos de respaldo en secreto y guárdelos de forma segura. Puede regenerar códigos de respaldo si sospecha que se han visto comprometidos.",
   "subtitle__codelist": "Guárdelos de forma segura y manténgalos en secreto.",
   "successMessage": "Los códigos de respaldo ahora están habilitados. Puede usar uno de estos para iniciar sesión en su cuenta, si pierde el acceso a su dispositivo de autenticación. Cada código solo se puede utilizar una vez.",
   "successSubtitle": "Puede usar uno de estos para iniciar sesión en su cuenta, si pierde el acceso a su dispositivo de autenticación.",
   "title": "Agregar verificación de código de respaldo",
   "title__codelist": "Códigos de respaldo"
  },
  "billingPage": {
   "accountCreditsSection": {
    "title": "Créditos de la cuenta",
    "viewHistory": "Ver historial de créditos"
   },
   "creditHistoryPage": {
    "tableHeader__amount": "Importe",
    "tableHeader__date": "Fecha",
    "title": "Historial de créditos de la cuenta"
   },
   "paymentHistorySection": {
    "empty": "No hay historial de pagos",
    "notFound": "No se ha encontrado el intento de pago",
    "tableHeader__amount": "Importe",
    "tableHeader__date": "Fecha",
    "tableHeader__status": "Estado"
   },
   "paymentMethodsSection": {
    "actionLabel__default": "Establecer como predeterminado",
    "actionLabel__remove": "Eliminar",
    "add": "Añadir nuevo método de pago",
    "addSubtitle": "Añade un nuevo método de pago a tu cuenta.",
    "cancelButton": "Cancelar",
    "formButtonPrimary__add": "Añadir método de pago",
    "formButtonPrimary__pay": "Pagar {{amount}}",
    "payWithTestCardButton": "Pagar con tarjeta de prueba",
    "removeMethod": {
     "messageLine1": "{{identifier}} se eliminará de esta cuenta.",
     "messageLine2": "Ya no podrás usar este método de pago y cualquier suscripción recurrente que dependa de él dejará de funcionar.",
     "successMessage": "{{paymentMethod}} se ha eliminado de tu cuenta.",
     "title": "Eliminar método de pago"
    },
    "title": "Métodos de pago"
   },
   "start": {
    "headerTitle__payments": "Pagos",
    "headerTitle__plans": "Planes",
    "headerTitle__statements": "Facturas",
    "headerTitle__subscriptions": "Suscripción"
   },
   "statementsSection": {
    "empty": "No hay facturas para mostrar",
    "itemCaption__paidForPlan": "Pagado por el plan {{plan}} {{period}}",
    "itemCaption__payerCredit": "Crédito del saldo de la cuenta",
    "itemCaption__proratedCredit": "Crédito proporcional por el tiempo no utilizado de la suscripción anterior",
    "itemCaption__subscribedAndPaidForPlan": "Suscrito y pagado por el plan {{plan}} {{period}}",
    "notFound": "Factura no encontrada",
    "tableHeader__amount": "Importe",
    "tableHeader__date": "Fecha",
    "title": "Facturas",
    "totalPaid": "Total pagado"
   },
   "subscriptionsListSection": {
    "actionLabel__manageSubscription": "Gestionar",
    "actionLabel__newSubscription": "Suscribirse a un plan",
    "actionLabel__switchPlan": "Cambiar de plan",
    "overview": "Resumen",
    "tableHeader__edit": "Editar",
    "tableHeader__plan": "Plan",
    "tableHeader__startDate": "Fecha de inicio",
    "title": "Suscripción"
   },
   "subscriptionsSection": {
    "actionLabel__default": "Gestionar"
   },
   "switchPlansSection": {
    "title": "Cambiar de plan"
   },
   "title": "Facturación"
  },
  "connectedAccountPage": {
   "formHint": "Seleccione un proveedor para conectar su cuenta.",
   "formHint__noAccounts": "No hay proveedores de cuentas externas disponibles.",
   "removeResource": {
    "messageLine1": "{{identifier}} será eliminado de esta cuenta.",
    "messageLine2": "Ya no podrá usar esta cuenta activa y las funciones dependientes ya no funcionarán.",
    "successMessage": "{{connectedAccount}} ha sido eliminado de su cuenta.",
    "title": "Eliminar cuenta conectada"
   },
   "socialButtonsBlockButton": "Conectar cuenta de {{provider | titleize}}",
   "successMessage": "El proveedor ha sido agregado a su cuenta",
   "title": "Agregar cuenta conectada"
  },
  "deletePage": {
   "actionDescription": "Escribe \"Eliminar cuenta\" a continuación para continuar.",
   "confirm": "Eliminar cuenta",
   "messageLine1": "¿Está seguro de que desea eliminar su cuenta? Es posible que se conserven algunos datos asociados. Para solicitar la eliminación completa de datos, póngase en contacto con el soporte técnico.",
   "messageLine2": "Esta acción es permanente e irreversible.",
   "title": "Eliminar cuenta"
  },
  "emailAddressPage": {
   "emailCode": {
    "formHint": "A esta dirección de correo electrónico se le enviará un correo electrónico con un Código de verificación.",
    "formSubtitle": "Introduzca el código de verificación enviado a {{identifier}}",
    "formTitle": "Código de verificación",
    "resendButton": "Re-enviar código",
    "successMessage": "El correo electrónico {{identifier}} se ha agregado a su cuenta."
   },
   "emailLink": {
    "formHint": "Se enviará un correo electrónico con un enlace de verificación a esta dirección de correo electrónico.",
    "formSubtitle": "Haga clic en el enlace de verificación en el correo electrónico enviado a {{identifier}}",
    "formTitle": "Enlace de verificación",
    "resendButton": "Reenviar enlace",
    "successMessage": "El correo electrónico {{identifier}} se ha agregado a su cuenta."
   },
   "enterpriseSSOLink": {
    "formButton": "Haga clic para iniciar sesión",
    "formSubtitle": "Complete el inicio de sesión con {{identifier}}"
   },
   "formHint": "Deberá verificar esta dirección de correo electrónico antes de añadirla a su cuenta.",
   "removeResource": {
    "messageLine1": "{{identifier}} será eliminado de esta cuenta.",
    "messageLine2": "Ya no podrá iniciar sesión con esta dirección de correo electrónico.",
    "successMessage": "{{emailAddress}} ha sido eliminado de su cuenta.",
    "title": "Eliminar dirección de correo electrónico"
   },
   "title": "Agregar dirección de correo electrónico",
   "verifyTitle": "Verificar correo electrónico"
  },
  "formButtonPrimary__add": "Agregar",
  "formButtonPrimary__continue": "Continuar",
  "formButtonPrimary__finish": "Terminar",
  "formButtonPrimary__remove": "Eliminar",
  "formButtonPrimary__save": "Guardar",
  "formButtonReset": "Cancelar",
  "mfaPage": {
   "formHint": "Seleccione un método para agregar.",
   "title": "Agregar verificación en dos pasos"
  },
  "mfaPhoneCodePage": {
   "backButton": "Usar número existente",
   "primaryButton__addPhoneNumber": "Agregar un número de teléfono",
   "removeResource": {
    "messageLine1": "{{identifier}} dejará de recibir el Código de verificación al iniciar sesión.",
    "messageLine2": "Es posible que su cuenta no sea tan segura. ¿Estás seguro de que quieres continuar?",
    "successMessage": "Se eliminó la verificación de dos pasos del código SMS para {{mfaPhoneCode}}",
    "title": "Eliminar la verificación en dos pasos"
   },
   "subtitle__availablePhoneNumbers": "Seleccione un número de teléfono para registrarse para la verificación en dos pasos del código SMS.",
   "subtitle__unavailablePhoneNumbers": "No hay números de teléfono disponibles para registrarse para la verificación en dos pasos del código SMS.",
   "successMessage1": "Al iniciar sesión, deberá ingresar un código de verificación enviado a este número de teléfono como un paso adicional.",
   "successMessage2": "Guarde estos códigos de respaldo y almacénelos en un lugar seguro. Si pierde el acceso a su dispositivo de autenticación, puede usar los códigos de respaldo para iniciar sesión.",
   "successTitle": "Verificación de código SMS habilitada",
   "title": "Agregar verificación de código SMS"
  },
  "mfaTOTPPage": {
   "authenticatorApp": {
    "buttonAbleToScan__nonPrimary": "Escanea el código QR en su lugar",
    "buttonUnableToScan__nonPrimary": "¿No puedes escanear el código QR?",
    "infoText__ableToScan": "Configure un nuevo método de inicio de sesión en su aplicación de autenticación y escanee el siguiente código QR para vincularlo a su cuenta.",
    "infoText__unableToScan": "Configure un nuevo método de inicio de sesión en su autenticador e ingrese la clave que se proporciona a continuación.",
    "inputLabel__unableToScan1": "Asegúrese de que las contraseñas basadas en el tiempo o de un solo uso estén habilitadas, luego termine de vincular su cuenta.",
    "inputLabel__unableToScan2": "Alternativamente, si su autenticador admite TOTP URIs, también puede copiar el URI completo."
   },
   "removeResource": {
    "messageLine1": "El código de verificación de este autenticador ya no será necesario al iniciar sesión.",
    "messageLine2": "Es posible que su cuenta no sea tan segura. ¿Estás seguro de que quieres continuar?",
    "successMessage": "Se eliminó la verificación en dos pasos a través de la aplicación de autenticación.",
    "title": "Eliminar la verificación en dos pasos"
   },
   "successMessage": "La verificación en dos pasos ahora está habilitada. Al iniciar sesión, deberá ingresar un código de verificación de este autenticador como un paso adicional.",
   "title": "Agregar aplicación de autenticación",
   "verifySubtitle": "Ingrese el código de verificación generado por su autenticador",
   "verifyTitle": "Código de verificación"
  },
  "mobileButton__menu": "Menú",
  "navbar": {
   "account": "Perfil",
   "apiKeys": "Claves de API",
   "billing": "Facturación",
   "description": "Gestiona la información de tu cuenta.",
   "security": "Seguridad",
   "title": "Cuenta"
  },
  "passkeyScreen": {
   "removeResource": {
    "messageLine1": "¿Estás seguro de que deseas eliminar este recurso?",
    "title": "Eliminar Recurso"
   },
   "subtitle__rename": "Ingresa el nuevo nombre para la clave de acceso.",
   "title__rename": "Renombrar Clave de Acceso"
  },
  "passwordPage": {
   "checkboxInfoText__signOutOfOtherSessions": "Se recomienda cerrar sesión en todos los demás dispositivos que puedan haber usado su contraseña anterior.",
   "readonly": "Su contraseña actualmente no puede ser editada porque solo puede iniciar sesión a través de la conexión empresarial.",
   "successMessage__set": "Su contraseña ha sido establecida.",
   "successMessage__signOutOfOtherSessions": "Todos los demás dispositivos han cerrado sesión.",
   "successMessage__update": "Tu contraseña ha sido actualizada.",
   "title__set": "Configurar la clave",
   "title__update": "Cambiar contraseña"
  },
  "phoneNumberPage": {
   "infoText": "Se enviará un mensaje de texto con un enlace de verificación a este número de teléfono.",
   "removeResource": {
    "messageLine1": "{{identifier}} será eliminado de esta cuenta.",
    "messageLine2": "Ya no podrá iniciar sesión con este número de teléfono.",
    "successMessage": "{{phoneNumber}} ha sido eliminado de su cuenta.",
    "title": "Eliminar número de teléfono"
   },
   "successMessage": "{{identifier}} ha sido añadido a tu cuenta.",
   "title": "Agregar el número de teléfono",
   "verifySubtitle": "Introduzca el código de verificación enviado a {{identifier}}",
   "verifyTitle": "Verificar número de teléfono"
  },
  "plansPage": {
   "title": "Planes"
  },
  "profilePage": {
   "fileDropAreaHint": "Cargue una imagen JPG, PNG, GIF o WEBP de menos de 10 MB",
   "imageFormDestructiveActionSubtitle": "Eliminar la imagen",
   "imageFormSubtitle": "Cargar imagen",
   "imageFormTitle": "Imagen de perfil",
   "readonly": "La información de su perfil ha sido proporcionada por la conexión empresarial y no puede ser editada.",
   "successMessage": "Tu perfil ha sido actualizado.",
   "title": "Actualizar Cuenta"
  },
  "start": {
   "activeDevicesSection": {
    "destructiveAction": "Cerrar sesión en el dispositivo",
    "title": "Dispositivos activos"
   },
   "connectedAccountsSection": {
    "actionLabel__connectionFailed": "Inténtelo nuevamente",
    "actionLabel__reauthorize": "Autorizar ahora",
    "destructiveActionTitle": "Quitar",
    "primaryButton": "Conectar cuenta",
    "subtitle__disconnected": "Esta cuenta se ha desconectado.",
    "subtitle__reauthorize": "Los permisos necesarios han sido actualizados, y podría estar experimentando funcionalidad limitada. Por favor, reautorice esta aplicación para evitar problemas.",
    "title": "Cuentas conectadas"
   },
   "dangerSection": {
    "deleteAccountButton": "Eliminar cuenta",
    "title": "Eliminar cuenta"
   },
   "emailAddressesSection": {
    "destructiveAction": "Eliminar dirección de correo electrónico",
    "detailsAction__nonPrimary": "Establecer como primario",
    "detailsAction__primary": "Completar la verificación",
    "detailsAction__unverified": "Completar la verificación",
    "primaryButton": "Agregar una dirección de correo electrónico",
    "title": "Correos electrónicos"
   },
   "enterpriseAccountsSection": {
    "primaryButton": "Conectar cuenta",
    "title": "Cuentas empresariales"
   },
   "headerTitle__account": "Cuenta",
   "headerTitle__security": "Seguridad",
   "mfaSection": {
    "backupCodes": {
     "actionLabel__regenerate": "Regenerar códigos",
     "headerTitle": "Códigos de respaldo",
     "subtitle__regenerate": "Obtenga un nuevo conjunto de códigos de respaldo seguros. Los códigos de respaldo anteriores se eliminarán y no podrán ser usados.",
     "title__regenerate": "Regenerar códigos de respaldo"
    },
    "phoneCode": {
     "actionLabel__setDefault": "Establecer por defecto",
     "destructiveActionLabel": "Eliminar número telefónico"
    },
    "primaryButton": "Añadir verificación de dos pasos",
    "title": "Verificación de dos pasos",
    "totp": {
     "destructiveActionTitle": "Eliminar",
     "headerTitle": "Aplicación de autenticación"
    }
   },
   "passkeysSection": {
    "menuAction__destructive": "Eliminar Clave de Acceso",
    "menuAction__rename": "Renombrar Clave de Acceso",
    "primaryButton": "Añadir una clave de acceso",
    "title": "Sección de Claves de Acceso"
   },
   "passwordSection": {
    "primaryButton__setPassword": "Establecer contraseña",
    "primaryButton__updatePassword": "Cambiar contraseña",
    "title": "Contraseña"
   },
   "phoneNumbersSection": {
    "destructiveAction": "Quitar número de teléfono",
    "detailsAction__nonPrimary": "Establecer como primario",
    "detailsAction__primary": "Completar la verificación",
    "detailsAction__unverified": "Completar la verificación",
    "primaryButton": "Agregar un número de teléfono",
    "title": "Números telefónicos"
   },
   "profileSection": {
    "primaryButton": "Actualizar perfil",
    "title": "Perfil"
   },
   "usernameSection": {
    "primaryButton__setUsername": "Crear nombre de usuario",
    "primaryButton__updateUsername": "Cambiar nombre de usuario",
    "title": "Nombre de usuario"
   },
   "web3WalletsSection": {
    "destructiveAction": "Quitar cartera",
    "detailsAction__nonPrimary": "Establecer como principal",
    "primaryButton": "Agregar cartera Web3",
    "title": "Cartera Web3",
    "web3SelectSolanaWalletScreen": {
     "subtitle": "Selecciona una cartera de Solana para conectarla a tu cuenta.",
     "title": "Añadir una cartera de Solana"
    }
   }
  },
  "usernamePage": {
   "successMessage": "Su nombre de usuario ha sido actualizado.",
   "title__set": "Actualizar nombre de usuario",
   "title__update": "Actualizar nombre de usuario"
  },
  "web3WalletPage": {
   "removeResource": {
    "messageLine1": "{{identifier}} será eliminado de esta cuenta.",
    "messageLine2": "Ya no podrá iniciar sesión con esta billetera web3.",
    "successMessage": "{{web3Wallet}} ha sido eliminado de su cuenta.",
    "title": "Eliminar la billetera web3"
   },
   "subtitle__availableWallets": "Seleccione una billetera web3 para conectarse a su cuenta.",
   "subtitle__unavailableWallets": "No hay billeteras web3 disponibles.",
   "successMessage": "La billetera ha sido agregada a su cuenta.",
   "title": "Añadir billetera Web3",
   "web3WalletButtonsBlockButton": "Conectar billetera"
  }
 },
 "web3SolanaWalletButtons": {
  "connect": "Conectar con {{walletName}}",
  "continue": "Continuar con {{walletName}}",
  "noneAvailable": "No se detectaron carteras Solana Web3. Instala una {{ solanaWalletsLink || link(\"wallet extension\") }} compatible con Web3."
 }
};

export const clerk: LocalizationResource = account;
