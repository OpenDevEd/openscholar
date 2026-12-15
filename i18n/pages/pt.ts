import type { LocalizationResource } from "@clerk/nextjs/types";

export { default as messages } from "@/messages/pt.json";

const account = {
 "locale": "pt-PT",
 "actionBlocked": {
  "subtitle": "Por motivos de segurança, não foi possível concluir este pedido.",
  "title": "Não foi possível concluir este pedido",
  "traceIdLabel": "Referência"
 },
 "backButton": "Voltar",
 "badge__activePlan": "Ativo",
 "badge__banned": "Bloqueado",
 "badge__canceledEndsAt": "Cancelado, Termina em {{ date | shortDate('pt-PT') }}",
 "badge__currentPlan": "Plano atual",
 "badge__default": "Padrão",
 "badge__deprovisioned": "Acesso retirado",
 "badge__endsAt": "Termina em {{ date | shortDate('pt-PT') }}",
 "badge__expired": "Expirado",
 "badge__freeTrial": "Período experimental",
 "badge__otherImpersonatorDevice": "Personificar outro dispositivo",
 "badge__pastDueAt": "Em atraso desde {{ date | shortDate('pt-PT') }}",
 "badge__pastDuePlan": "Em atraso",
 "badge__primary": "Principal",
 "badge__renewsAt": "Renova em {{ date | shortDate('pt-PT') }}",
 "badge__requiresAction": "Requer ação",
 "badge__startsAt": "Começa em {{ date | shortDate('pt-PT') }}",
 "badge__thisDevice": "Este dispositivo",
 "badge__trialEndsAt": "O período experimental termina em {{ date | shortDate('pt-PT') }}",
 "badge__unverified": "Não verificado",
 "badge__upcomingPlan": "Plano seguinte",
 "badge__userDevice": "Dispositivo do utilizador",
 "badge__you": "O utilizador",
 "createOrganization": {
  "formButtonSubmit": "Criar organização",
  "invitePage": {
   "formButtonReset": "Ignorar"
  },
  "title": "Criar organização"
 },
 "dates": {
  "lastDay": "Ontem às {{ date | timeString('pt-PT') }}",
  "next6Days": "{{ date | weekday('pt-PT','long') }} às {{ date | timeString('pt-PT') }}",
  "nextDay": "Amanhã às {{ date | timeString('pt-PT') }}",
  "numeric": "{{ date | numeric('pt-PT') }}",
  "previous6Days": "Último {{ date | weekday('pt-PT','long') }} às {{ date | timeString('pt-PT') }}",
  "sameDay": "Hoje às {{ date | timeString('pt-PT') }}"
 },
 "dividerText": "ou",
 "footerActionLink__alternativePhoneCodeProvider": "Enviar código por SMS em alternativa",
 "footerActionLink__useAnotherMethod": "Utilize outro método",
 "footerPageLink__help": "Ajuda",
 "footerPageLink__privacy": "Privacidade",
 "footerPageLink__terms": "Termos de utilização",
 "formButtonPrimary": "Continuar",
 "formButtonPrimary__verify": "Verificar",
 "formFieldAction__forgotPassword": "Esqueceu a palavra-passe?",
 "formFieldAction__hidePassword": "Ocultar palavra-passe",
 "formFieldAction__showPassword": "Mostrar palavra-passe",
 "formFieldError__matchingPasswords": "As palavras-passe coincidem.",
 "formFieldError__notMatchingPasswords": "As palavras-passe não coincidem.",
 "formFieldError__verificationLinkExpired": "A ligação de verificação expirou. Solicite uma nova ligação.",
 "formFieldHintText__optional": "Opcional",
 "formFieldHintText__slug": "Um slug é um identificador legível por humanos que tem de ser único. É frequentemente utilizado em URLs.",
 "formFieldInputPlaceholder__apiKeyDescription": "Explique por que motivo está a gerar esta chave",
 "formFieldInputPlaceholder__apiKeyExpirationDate": "Selecionar data",
 "formFieldInputPlaceholder__apiKeyName": "Introduza o nome da sua chave secreta",
 "formFieldInputPlaceholder__backupCode": "Insira o código de backup",
 "formFieldInputPlaceholder__confirmDeletionUserAccount": "Eliminar conta",
 "formFieldInputPlaceholder__emailAddress": "Insira o seu endereço de e-mail",
 "formFieldInputPlaceholder__emailAddress_username": "Insira o seu e-mail ou nome de utilizador",
 "formFieldInputPlaceholder__emailAddresses": "Insira um ou mais endereços de e-mail separados por espaços ou vírgulas",
 "formFieldInputPlaceholder__firstName": "Insira o seu primeiro nome",
 "formFieldInputPlaceholder__lastName": "Insira o seu apelido",
 "formFieldInputPlaceholder__organizationDomain": "Insira o domínio da organização",
 "formFieldInputPlaceholder__organizationDomainEmailAddress": "Insira o endereço de e-mail do domínio da organização",
 "formFieldInputPlaceholder__organizationName": "Insira o nome da organização",
 "formFieldInputPlaceholder__organizationSlug": "Insira o identificador da organização (slug)",
 "formFieldInputPlaceholder__password": "Insira a sua palavra-passe",
 "formFieldInputPlaceholder__phoneNumber": "Insira o seu número de telemóvel",
 "formFieldInputPlaceholder__signUpPassword": "Crie uma palavra-passe",
 "formFieldInputPlaceholder__username": "Insira o seu nome de utilizador",
 "formFieldInput__emailAddress_format": "Formato de exemplo: nome@exemplo.com",
 "formFieldLabel__apiKey": "Chave de API",
 "formFieldLabel__apiKeyDescription": "Descrição",
 "formFieldLabel__apiKeyExpiration": "Expiração",
 "formFieldLabel__apiKeyName": "Nome da chave secreta",
 "formFieldLabel__automaticInvitations": "Ativar convites automáticos para este domínio",
 "formFieldLabel__backupCode": "Código de backup",
 "formFieldLabel__confirmDeletion": "Confirmar exclusão",
 "formFieldLabel__confirmPassword": "Confirmar palavra-passe",
 "formFieldLabel__currentPassword": "Palavra-passe atual",
 "formFieldLabel__emailAddress": "Endereço de e-mail",
 "formFieldLabel__emailAddress_username": "E-mail ou nome de utilizador",
 "formFieldLabel__emailAddresses": "Endereços de e-mail",
 "formFieldLabel__firstName": "Nome",
 "formFieldLabel__lastName": "Apelido",
 "formFieldLabel__newPassword": "Nova palavra-passe",
 "formFieldLabel__organizationDomain": "Domínio",
 "formFieldLabel__organizationDomainDeletePending": "Eliminar convites e sugestões pendentes",
 "formFieldLabel__organizationDomainEmailAddress": "Endereço de e-mail de verificação",
 "formFieldLabel__organizationDomainEmailAddressDescription": "Endereço de e-mail para receber um código e verificar este domínio",
 "formFieldLabel__organizationName": "Nome da organização",
 "formFieldLabel__organizationSlug": "Slug do URL",
 "formFieldLabel__passkeyName": "Nome da chave de acesso",
 "formFieldLabel__password": "Palavra-passe",
 "formFieldLabel__phoneNumber": "Telemóvel",
 "formFieldLabel__role": "Função",
 "formFieldLabel__signOutOfOtherSessions": "Terminar sessão em todos os outros dispositivos",
 "formFieldLabel__username": "Nome de utilizador",
 "identityPreviewEditButton__emailAddress": "Editar endereço de correio eletrónico",
 "identityPreviewEditButton__identifier": "Editar identificador",
 "identityPreviewEditButton__phoneNumber": "Editar número de telefone",
 "lastAuthenticationStrategy": "Último uso",
 "maintenanceMode": "Modo de Manutenção",
 "membershipRole__admin": "Administrador",
 "membershipRole__basicMember": "Membro",
 "membershipRole__guestMember": "Convidado",
 "paginationButton__next": "Próximo",
 "paginationButton__previous": "Anterior",
 "paginationRowText__displaying": "Apresentando",
 "paginationRowText__of": "de",
 "reverification": {
  "alternativeMethods": {
   "actionLink": "Obter ajuda",
   "actionText": "Não tem nenhum destes métodos?",
   "blockButton__backupCode": "Utilizar um código de recuperação",
   "blockButton__emailCode": "Código por e-mail para {{identifier}}",
   "blockButton__passkey": "Utilizar a sua chave de acesso",
   "blockButton__password": "Continuar com a sua palavra-passe",
   "blockButton__phoneCode": "Enviar código SMS para {{identifier}}",
   "blockButton__totp": "Utilizar a sua aplicação autenticadora",
   "getHelp": {
    "blockButton__emailSupport": "Enviar e-mail ao suporte",
    "content": "Se tiver dificuldades em verificar a sua conta, envie-nos um e-mail e faremos o possível para restaurar o acesso com a maior brevidade.",
    "title": "Obter ajuda"
   },
   "subtitle": "Está com dificuldades? Pode utilizar qualquer um destes métodos para verificação.",
   "title": "Utilizar outro método"
  },
  "backupCodeMfa": {
   "subtitle": "Introduza o código de recuperação que recebeu ao configurar a autenticação em duas etapas",
   "title": "Introduza um código de recuperação"
  },
  "emailCode": {
   "formTitle": "Código de verificação",
   "resendButton": "Não recebeu um código? Reenviar",
   "subtitle": "Introduza o código enviado para o seu e-mail para continuar",
   "title": "Verificação necessária"
  },
  "noAvailableMethods": {
   "message": "Não é possível prosseguir com a verificação. Não existe um fator de autenticação adequado configurado.",
   "subtitle": "Ocorreu um erro",
   "title": "Não é possível verificar a sua conta"
  },
  "passkey": {
   "blockButton__passkey": "Utilizar a sua chave de acesso",
   "subtitle": "A utilização da sua chave de acesso confirma a sua identidade. O dispositivo pode pedir a sua impressão digital, rosto ou bloqueio de ecrã.",
   "title": "Utilizar a sua chave de acesso"
  },
  "password": {
   "actionLink": "Utilizar outro método",
   "subtitle": "Introduza a sua palavra-passe atual para continuar",
   "title": "Verificação necessária"
  },
  "phoneCode": {
   "formTitle": "Código de verificação",
   "resendButton": "Não recebeu um código? Reenviar",
   "subtitle": "Introduza o código enviado para o seu telemóvel para continuar",
   "title": "Verificação necessária"
  },
  "phoneCodeMfa": {
   "formTitle": "Código de verificação",
   "resendButton": "Não recebeu um código? Reenviar",
   "subtitle": "Introduza o código enviado para o seu telemóvel para continuar",
   "title": "Verificação necessária"
  },
  "totpMfa": {
   "formTitle": "Código de verificação",
   "subtitle": "Introduza o código gerado pela sua aplicação autenticadora para continuar",
   "title": "Verificação necessária"
  }
 },
 "searchInput": {
  "action__clear": "Limpar pesquisa"
 },
 "signIn": {
  "accountSwitcher": {
   "action__addAccount": "Adicionar conta",
   "action__signOutAll": "Terminar sessão de todas as contas",
   "subtitle": "Selecione a conta com a qual pretende continuar.",
   "title": "Escolher uma conta"
  },
  "alternativeMethods": {
   "actionLink": "Ajuda",
   "actionText": "Não tem nenhum destes métodos?",
   "blockButton__backupCode": "Utilize um código de backup",
   "blockButton__emailCode": "Enviar código para {{identifier}}",
   "blockButton__emailLink": "Enviar ligação para {{identifier}}",
   "blockButton__passkey": "Utilizar chave de acesso",
   "blockButton__password": "Iniciar sessão com palavra-passe",
   "blockButton__phoneCode": "Enviar código para {{identifier}}",
   "blockButton__totp": "Utilize o seu autenticador",
   "getHelp": {
    "blockButton__emailSupport": "E-mail de suporte",
    "content": "Se estiver com dificuldades para entrar na sua conta, envie-nos um e-mail e iremos ajudar-te a restaurar o acesso o mais rápido possível.",
    "title": "Ajuda"
   },
   "subtitle": "Está com dificuldades? Pode utilizar qualquer um destes métodos para iniciar sessão.",
   "title": "Utilize outro método"
  },
  "alternativePhoneCodeProvider": {
   "formTitle": "Código de verificação",
   "resendButton": "Não recebeu um código? Reenviar",
   "subtitle": "para continuar em Openscholar",
   "title": "Verifique o {{provider}}"
  },
  "backupCodeMfa": {
   "subtitle": "para continuar em Openscholar",
   "title": "Insira um código de backup"
  },
  "emailCode": {
   "formTitle": "Código de verificação",
   "resendButton": "Reenviar código",
   "subtitle": "para continuar em Openscholar",
   "title": "Verifique o seu e-mail"
  },
  "emailCodeMfa": {
   "formTitle": "Verifique o seu e-mail",
   "resendButton": "Não recebeu um código? Reenviar",
   "subtitle": "para continuar em Openscholar",
   "title": "Verifique o seu e-mail"
  },
  "emailLink": {
   "clientMismatch": {
    "subtitle": "O cliente não corresponde ao esperado. Tente novamente.",
    "title": "Erro de cliente"
   },
   "expired": {
    "subtitle": "Retorne para a aba original para continuar",
    "title": "Esta ligação de verificação expirou"
   },
   "failed": {
    "subtitle": "Retorne para a aba original para continuar",
    "title": "Esta ligação de verificação é inválida"
   },
   "formSubtitle": "Utilize a ligação enviada para o seu e-mail",
   "formTitle": "Link de verificação",
   "loading": {
    "subtitle": "Será redirecionado em breve",
    "title": "A iniciar sessão..."
   },
   "resendButton": "Não recebeu uma ligação? Reenviar",
   "subtitle": "para continuar em Openscholar",
   "title": "Verifique o seu e-mail",
   "unusedTab": {
    "title": "Já pode fechar esta aba"
   },
   "verified": {
    "subtitle": "Será redirecionado em breve",
    "title": "Sessão iniciada com sucesso"
   },
   "verifiedSwitchTab": {
    "subtitle": "Regresse ao separador original para continuar",
    "subtitleNewTab": "Regresse ao novo separador que foi aberto para continuar",
    "titleNewTab": "Sessão iniciada noutro separador"
   },
   "verifiedTransferable": {
    "subtitle": "Volte ao separador original para continuar",
    "title": "Correio eletrónico verificado"
   }
  },
  "emailLinkMfa": {
   "formSubtitle": "Utilize a ligação de verificação enviada para o seu e-mail",
   "resendButton": "Não recebeu a ligação? Reenviar",
   "subtitle": "para continuar em Openscholar",
   "title": "Verifique o seu e-mail"
  },
  "enterpriseConnections": {
   "subtitle": "Selecione a conta empresarial com a qual pretende continuar.",
   "title": "Escolha a sua conta empresarial"
  },
  "enterpriseSSO": {
   "formButtonPrimary": "Continuar com SSO"
  },
  "forgotPassword": {
   "formTitle": "Código de redefinição de palavra-passe",
   "resendButton": "Não recebeu um código? Reenviar",
   "subtitle": "para redefinir a sua palavra-passe",
   "subtitle_email": "Primeiro, introduza o código enviado para o seu endereço de e-mail",
   "subtitle_phone": "Primeiro, introduza o código enviado para o seu telemóvel",
   "title": "Redefinir palavra-passe"
  },
  "forgotPasswordAlternativeMethods": {
   "blockButton__resetPassword": "Repor a palavra-passe",
   "label__alternativeMethods": "Ou inicie sessão com outro método.",
   "title": "Esqueceu-se da palavra-passe?"
  },
  "newDeviceVerificationNotice": "Está a iniciar sessão a partir de um novo dispositivo. Estamos a solicitar verificação para manter a sua conta segura.",
  "noAvailableMethods": {
   "message": "Não foi possível iniciar sessão. Não existe qualquer método de autenticação disponível.",
   "subtitle": "Ocorreu um erro",
   "title": "Não foi possível iniciar sessão"
  },
  "passkey": {
   "subtitle": "Utilize a sua chave de acesso para autenticação.",
   "title": "Autenticação com Chave de Acesso"
  },
  "password": {
   "actionLink": "Utilize outro método",
   "subtitle": "para continuar em Openscholar",
   "title": "Insira a sua palavra-passe"
  },
  "passwordCompromised": {
   "title": "Palavra-passe comprometida"
  },
  "passwordPwned": {
   "title": "Este password foi comprometido em uma violação de dados. Escolha outro por motivos de segurança."
  },
  "passwordUntrusted": {
   "title": "Palavra-passe não fiável"
  },
  "phoneCode": {
   "formTitle": "Código de verificação",
   "resendButton": "Reenviar código",
   "subtitle": "para continuar em Openscholar",
   "title": "Verifique o seu telemóvel"
  },
  "phoneCodeMfa": {
   "formTitle": "Código de verificação",
   "resendButton": "Reenviar código",
   "subtitle": "Insira o código enviado para o seu número de telemóvel",
   "title": "Verifique o seu telemóvel"
  },
  "protectCheck": {
   "loading": "A carregar…",
   "retryButton": "Tentar novamente",
   "subtitle": "Aguarde enquanto verificamos o seu pedido.",
   "title": "A verificar o seu pedido"
  },
  "resetPassword": {
   "formButtonPrimary": "Repor Palavra-passe",
   "requiredMessage": "Por motivos de segurança, é necessário redefinir a sua palavra-passe.",
   "successMessage": "A sua palavra-passe foi alterada com sucesso. A iniciar sessão, aguarde um momento.",
   "title": "Repor Palavra-passe"
  },
  "resetPasswordMfa": {
   "detailsLabel": "Precisamos verificar a sua identidade antes de redefinir a palavra-passe."
  },
  "ssoBypass": {
   "actionLink": "Não consegue utilizar o SSO?",
   "code": {
    "resendButton": "Não recebeu o código? Reenviar",
    "subtitle": "para continuar em Openscholar",
    "title": "Verifique o seu correio eletrónico"
   },
   "notice": "A sua organização exige início de sessão único. Se continuar sem ele, fica registado."
  },
  "start": {
   "actionLink": "Registar-se",
   "actionLink__join_waitlist": "Juntar-se à lista de espera",
   "actionLink__use_email": "Usar e-mail",
   "actionLink__use_email_username": "Usar e-mail ou nome de utilizador",
   "actionLink__use_passkey": "Usar chave de acesso",
   "actionLink__use_phone": "Usar telemóvel",
   "actionLink__use_username": "Usar nome de utilizador",
   "actionText": "Não tem conta?",
   "actionText__join_waitlist": "Ainda não tem uma conta? Junte-se à lista de espera.",
   "alternativePhoneCodeProvider": {
    "actionLink": "Utilizar outro método",
    "label": "Número de telemóvel {{provider}}",
    "subtitle": "Introduza o seu número de telemóvel para receber um código de verificação no {{provider}}.",
    "title": "Inicie sessão em Openscholar com {{provider}}"
   },
   "subtitle": "Inicie sessão para aceder às suas pesquisas, biblioteca e triagens.",
   "title": "Entrar",
   "titleCombined": "Continuar em Openscholar",
   "subtitleCombined": "Inicie sessão para aceder às suas pesquisas, biblioteca e triagens."
  },
  "totpMfa": {
   "formTitle": "Código de verificação",
   "subtitle": "Insira o código de verificação enviado para o seu dispositivo.",
   "title": "Verificação de duas etapas"
  },
  "web3Solana": {
   "subtitle": "Selecione uma carteira abaixo para iniciar sessão",
   "title": "Iniciar sessão com Solana"
  }
 },
 "signInEnterPasswordTitle": "Insira a sua palavra-passe",
 "signUp": {
  "alternativePhoneCodeProvider": {
   "resendButton": "Não recebeu um código? Reenviar",
   "subtitle": "Introduza o código de verificação enviado para o seu {{provider}}",
   "title": "Verifique o seu {{provider}}"
  },
  "continue": {
   "actionLink": "Entrar",
   "actionText": "Já possui uma conta?",
   "subtitle": "para continuar em Openscholar",
   "title": "Preencha os campos ausentes"
  },
  "emailCode": {
   "formSubtitle": "Introduza o código enviado para o seu e-mail",
   "formTitle": "Código de verificação",
   "resendButton": "Não recebeu o código? Reenviar",
   "subtitle": "para continuar em Openscholar",
   "title": "Verifique o seu e-mail"
  },
  "emailLink": {
   "clientMismatch": {
    "subtitle": "Parece que houve um erro com a sua sessão. Tente novamente.",
    "title": "Erro de sessão"
   },
   "formSubtitle": "Utilize a ligação enviada para o seu e-mail",
   "formTitle": "Link de verificação",
   "loading": {
    "title": "A registar..."
   },
   "resendButton": "Reenviar ligação",
   "subtitle": "para continuar em Openscholar",
   "title": "Verifique o seu e-mail",
   "verified": {
    "title": "Registo realizado com sucesso"
   },
   "verifiedSwitchTab": {
    "subtitle": "Volte para a nova aba que foi aberta para continuar",
    "subtitleNewTab": "Volte para a aba anterior para continuar",
    "title": "E-mail verificado com sucesso"
   }
  },
  "enterpriseConnections": {
   "subtitle": "Selecione a conta empresarial com a qual pretende continuar.",
   "title": "Escolha a sua conta empresarial"
  },
  "legalConsent": {
   "checkbox": {
    "label__onlyPrivacyPolicy": "Aceito a Política de Privacidade",
    "label__onlyTermsOfService": "Aceito os Termos de Serviço",
    "label__termsOfServiceAndPrivacyPolicy": "Aceito os {{ termsOfServiceLink || link(\"Termos de Serviço\") }} e a {{ privacyPolicyLink || link(\"Política de Privacidade\") }}"
   },
   "continue": {
    "subtitle": "Ao continuar, concorda com os termos acima.",
    "title": "Continuar"
   }
  },
  "phoneCode": {
   "formSubtitle": "Introduza o código enviado para o seu telemóvel",
   "formTitle": "Código de verificação",
   "resendButton": "Não recebeu o código? Reenviar",
   "subtitle": "para continuar em Openscholar",
   "title": "Verifique o seu telemóvel"
  },
  "protectCheck": {
   "loading": "A carregar…",
   "retryButton": "Tentar novamente",
   "subtitle": "Aguarde enquanto verificamos o seu pedido.",
   "title": "A verificar o seu pedido"
  },
  "restrictedAccess": {
   "actionLink": "Contactar suporte",
   "actionText": "Precisa de ajuda?",
   "blockButton__emailSupport": "Enviar e-mail para suporte",
   "blockButton__joinWaitlist": "Junte-se à lista de espera",
   "subtitle": "O seu acesso está restrito. Para mais informações, entre em contacto connosco.",
   "subtitleWaitlist": "Estamos a aguardar a sua entrada na lista de espera. Agradecemos pela paciência.",
   "title": "Acesso Restrito"
  },
  "start": {
   "actionLink": "Entrar",
   "actionLink__use_email": "Usar e-mail",
   "actionLink__use_phone": "Usar telemóvel",
   "actionText": "Já tem uma conta?",
   "alternativePhoneCodeProvider": {
    "actionLink": "Utilizar outro método",
    "label": "Número de telemóvel {{provider}}",
    "subtitle": "Introduza o seu número de telemóvel para receber um código de verificação no {{provider}}.",
    "title": "Registe-se em Openscholar com {{provider}}"
   },
   "subtitle": "Gratuito durante a alfa pública. Não é preciso cartão.",
   "subtitleCombined": "Gratuito durante a alfa pública. Não é preciso cartão.",
   "title": "Criar a sua conta",
   "titleCombined": "Criar a sua conta"
  },
  "web3Solana": {
   "subtitle": "Selecione uma carteira abaixo para se registar",
   "title": "Registar-se com Solana"
  }
 },
 "socialButtonsBlockButton": "Continuar com {{provider|titleize}}",
 "socialButtonsBlockButtonManyInView": "Continuar com {{provider|titleize}}",
 "unstable__errors": {
  "action_blocked": "Não foi possível concluir esta ação. Tente novamente mais tarde ou contacte o suporte se o problema persistir.",
  "already_a_member_in_organization": "Já é membro nesta organização.",
  "api_key_name_already_exists": "Já existe uma chave de API com este nome.",
  "api_key_usage_exceeded": "Atingiu o limite de utilização. Pode remover o limite mudando para um plano pago.",
  "avatar_file_size_exceeded": "O tamanho do ficheiro excede o limite máximo de 10 MB. Por favor, escolha um ficheiro mais pequeno.",
  "avatar_file_type_invalid": "Tipo de ficheiro não suportado. Por favor, carregue uma imagem JPG, PNG, GIF ou WEBP.",
  "captcha_invalid": "Não foi possível concluir o registo devido a falhas nas validações de segurança. Atualize a página para tentar novamente ou contacte o suporte para obter ajuda adicional.",
  "captcha_unavailable": "Não foi possível concluir o registo devido a uma falha na validação de bot. Atualize a página para tentar novamente ou contacte o suporte para obter ajuda adicional.",
  "form_code_incorrect": "Código incorreto.",
  "form_email_address_blocked": "Não são suportados serviços de e-mail temporários. Utilize o seu endereço de e-mail habitual para criar uma conta.",
  "form_identifier_exists__email_address": "O endereço de e-mail já está em uso.",
  "form_identifier_not_found": "Não foi possível encontrar uma conta com esses dados.",
  "form_new_password_matches_current": "A nova palavra-passe não pode ser igual à palavra-passe atual.",
  "form_param_format_invalid": "Formato inválido.",
  "form_param_format_invalid__email_address": "O endereço de e-mail deve ser válido.",
  "form_param_nil": "Este campo é obrigatório.",
  "form_password_incorrect": "Palavra-passe incorreta.",
  "form_password_length_too_short": "A palavra-passe é muito curta.",
  "form_password_matches_identifier": "A palavra-passe não pode ser igual ao seu correio eletrónico, número de telefone ou nome de utilizador. Por segurança da conta, utilize outra palavra-passe.",
  "form_password_not_strong_enough": "A sua palavra-passe não é forte o suficiente.",
  "form_password_or_identifier_incorrect": "A palavra-passe ou o endereço de e-mail está incorreto. Tente novamente ou utilize outro método.",
  "form_password_pwned": "Esta palavra-passe foi encontrada como parte de uma violação e não pode ser usada, por favor, tente outra palavra-passe.",
  "form_password_pwned__sign_in": "Esta palavra-passe foi encontrada como parte de uma violação e não pode ser utilizada para iniciar sessão. Escolha outra.",
  "form_password_untrusted__sign_in": "Esta palavra-passe não é considerada segura. Escolha outra para continuar.",
  "form_password_validation_failed": "Falha na validação da palavra-passe.",
  "form_username_invalid_length": "O nome de utilizador deve ter entre 3 e 50 caracteres.",
  "form_username_needs_non_number_char": "O seu nome de utilizador deve conter pelo menos um carácter não numérico.",
  "identification_deletion_failed": "Não pode eliminar o seu último identificador.",
  "insufficient_seats_change_plan": "A sua organização não tem lugares suficientes para convidar o número de membros pretendido. Mude para um plano que suporte o número de membros que pretende convidar.",
  "insufficient_seats_contact_support": "A sua organização não tem lugares suficientes para convidar o número de membros pretendido. Contacte o suporte.",
  "not_allowed_access": "O endereço de e-mail ou número de telemóvel não é permitido para registo. Isto pode dever-se à utilização de '+', '=', '#' ou '.' no endereço de e-mail, ao uso de um domínio associado a um serviço de e-mail temporário ou a uma exclusão explícita.",
  "oauth_access_denied": "Não concedeu acesso à sua conta.",
  "organization_membership_quota_exceeded": "Atingiu o limite de associações a organizações, incluindo convites pendentes.",
  "organization_not_found_or_unauthorized": "Já não é membro desta organização. Escolha outra ou crie uma nova.",
  "organization_not_found_or_unauthorized_with_create_organization_disabled": "Já não é membro desta organização. Escolha outra.",
  "passkey_already_exists": "Já existe uma chave de acesso registada neste dispositivo.",
  "passkey_not_supported": "As chaves de acesso não são suportadas neste dispositivo.",
  "passkey_pa_not_supported": "As chaves de acesso não são suportadas neste autenticador de plataforma.",
  "passkey_registration_cancelled": "O registo da chave de acesso foi cancelado ou expirou.",
  "passkey_retrieval_cancelled": "A verificação da chave de acesso foi cancelada ou expirou.",
  "passwordComplexity": {
   "maximumLength": "menos de {{length}} caracteres",
   "minimumLength": "{{length}} ou mais caracteres",
   "requireLowercase": "uma letra minúscula",
   "requireNumbers": "um número",
   "requireSpecialCharacter": "um carácter especial",
   "requireUppercase": "uma letra maiúscula",
   "sentencePrefix": "A sua palavra-passe deve conter"
  },
  "protect_check_execution_failed": "A verificação não foi concluída. Tente novamente.",
  "protect_check_invalid_script": "Não foi possível carregar a verificação. Contacte o suporte se o problema persistir.",
  "protect_check_invalid_sdk_url": "Não foi possível iniciar a verificação. Contacte o suporte.",
  "protect_check_required": "Este início de sessão precisa de um passo de verificação adicional que não pode ser apresentado aqui. Tente novamente ou utilize outro método de início de sessão.",
  "protect_check_script_load_failed": "Não foi possível carregar a verificação. Pode dever-se a um problema de rede ou a uma Política de Segurança de Conteúdos que bloqueia o script de verificação. Tente novamente ou contacte o suporte.",
  "protect_check_timed_out": "A verificação não foi concluída a tempo. Tente novamente.",
  "protect_check_unsupported_environment": "A verificação não é suportada neste ambiente. Continue num navegador padrão ou contacte o suporte.",
  "session_exists": "Já está conectado.",
  "sso_bypass_domain_not_served": "Não foi possível adicionar este membro porque o endereço de correio eletrónico não é abrangido por nenhuma ligação.",
  "ticket_expired_code": "Esta ligação expirou. Comece de novo ou peça uma nova ligação.",
  "ticket_invalid_code": "Esta ligação já não é válida ou já foi utilizada. Comece de novo ou peça uma nova ligação.",
  "too_many_requests": "Demasiados pedidos. Tente novamente dentro de momentos.",
  "too_many_unverified_identifications": "Há demasiadas verificações pendentes nesta conta. Remova um correio eletrónico, número de telefone ou carteira não verificados de que já não precise, ou aguarde alguns minutos até expirar uma configuração de chave de acesso incompleta, e tente novamente.",
  "verification_expired": "Esta verificação expirou. Tente novamente.",
  "verification_failed": "Demasiadas tentativas falhadas. Tente novamente com o mesmo método ou outro.",
  "web3_missing_identifier": "Falta um identificador Web3. Tente novamente.",
  "web3_signature_request_rejected": "Rejeitou o pedido de assinatura. Tente novamente para continuar.",
  "web3_solana_signature_generation_failed": "Ocorreu um erro ao gerar a assinatura. Tente novamente para continuar.",
  "zxcvbn": {
   "couldBeStronger": "A sua palavra-passe funciona, mas poderia ser mais forte. Tente adicionar mais caracteres.",
   "goodPassword": "A sua palavra-passe cumpre todos os requisitos necessários.",
   "notEnough": "A sua palavra-passe não é forte o suficiente.",
   "suggestions": {
    "allUppercase": "Utilize apenas algumas letras maiúsculas, não todas.",
    "anotherWord": "Adicione palavras menos comuns.",
    "associatedYears": "Evite anos associados a si.",
    "capitalization": "Utilize letras maiúsculas além da primeira letra.",
    "dates": "Evite datas e anos associados a si.",
    "l33t": "Evite substituições previsíveis de letras, como '@' por 'a'.",
    "longerKeyboardPattern": "Utilize padrões de teclado mais longos e altere várias vezes a direção da escrita.",
    "noNeed": "Pode criar palavras-passe fortes sem utilizar símbolos, números ou letras maiúsculas.",
    "pwned": "Se usar esta palavra-passe noutro lugar, deve mudá-la.",
    "recentYears": "Evite anos recentes.",
    "repeated": "Evite palavras e caracteres repetidos.",
    "reverseWords": "Evite utilizar palavras comuns escritas de \"trás para frente\".",
    "sequences": "Evite sequências comuns de caracteres.",
    "useWords": "Utilize várias palavras, mas evite expressões comuns."
   },
   "warnings": {
    "common": "Esta é uma palavra-passe frequentemente utilizada.",
    "commonNames": "Nomes e apelidos comuns são fáceis de adivinhar.",
    "dates": "Datas são fáceis de adivinhar.",
    "extendedRepeat": "Padrões de caracteres repetidos, como \"abcabcabc\" são fáceis de adivinhar.",
    "keyPattern": "Padrões curtos de teclado são fáceis de adivinhar.",
    "namesByThemselves": "Nomes ou apelidos são fáceis de adivinhar.",
    "pwned": "A sua palavra-passe foi exposta numa violação de dados na Internet.",
    "recentYears": "Anos recentes são fáceis de adivinhar.",
    "sequences": "Sequências comuns de caracteres, como \"abc\" são fáceis de adivinhar.",
    "similarToCommon": "Esta é semelhante a uma palavra-passe frequentemente utilizada.",
    "simpleRepeat": "Caracteres repetidos, como \"aaa\" são fáceis de adivinhar.",
    "straightRow": "Letras que vêm em sequência no teclado são fáceis de adivinhar.",
    "topHundred": "Esta é uma palavra-passe usada frequentemente.",
    "topTen": "Esta é uma palavra-passe muito usada.",
    "userInputs": "Não deve conter quaisquer dados pessoais ou relacionados com a página.",
    "wordByItself": "Palavras simples são fáceis de adivinhar."
   }
  }
 },
 "userButton": {
  "action__addAccount": "Adicionar conta",
  "action__closeUserMenu": "Fechar menu do utilizador",
  "action__manageAccount": "Configurar conta",
  "action__openUserMenu": "Abrir menu do utilizador",
  "action__signOut": "Terminar sessão",
  "action__signOutAll": "Terminar sessão de todas as contas",
  "label__accountActions": "Ações da conta",
  "label__activeSessions": "Sessões ativas",
  "label__userButtonPopover": "Painel da conta"
 },
 "userProfile": {
  "apiKeysPage": {
   "title": "Chaves de API"
  },
  "backupCodePage": {
   "actionLabel__copied": "Copiado!",
   "actionLabel__copy": "Copiar tudo",
   "actionLabel__download": "Download .txt",
   "actionLabel__print": "Imprimir",
   "infoText1": "Códigos de backup serão ativados para esta conta.",
   "infoText2": "Guarde-os em segurança e não os partilhe. Pode gerar novos códigos de recuperação se suspeitar que tenham sido comprometidos.",
   "subtitle__codelist": "Guarde-os em segurança e não os partilhe.",
   "successMessage": "Os códigos de recuperação foram ativados para esta conta. Pode utilizar um deles para iniciar sessão na sua conta caso perca o acesso ao seu dispositivo de autenticação. Cada código só pode ser utilizado uma vez.",
   "successSubtitle": "Pode utilizar um deles para iniciar sessão na sua conta caso perca o acesso ao seu dispositivo de autenticação.",
   "title": "Adicionar código de backup para verificação",
   "title__codelist": "Códigos de backup"
  },
  "billingPage": {
   "accountCreditsSection": {
    "title": "Créditos da conta",
    "viewHistory": "Ver histórico de créditos"
   },
   "creditHistoryPage": {
    "tableHeader__amount": "Montante",
    "tableHeader__date": "Data",
    "title": "Histórico de créditos da conta"
   },
   "paymentHistorySection": {
    "empty": "Sem histórico de pagamentos",
    "notFound": "Tentativa de pagamento não encontrada",
    "tableHeader__amount": "Montante",
    "tableHeader__date": "Data",
    "tableHeader__status": "Estado"
   },
   "paymentMethodsSection": {
    "actionLabel__default": "Definir como predefinido",
    "actionLabel__remove": "Remover",
    "add": "Adicionar novo método de pagamento",
    "addSubtitle": "Adicione um novo método de pagamento à sua conta.",
    "cancelButton": "Cancelar",
    "formButtonPrimary__add": "Adicionar método de pagamento",
    "formButtonPrimary__pay": "Pagar {{amount}}",
    "payWithTestCardButton": "Pagar com cartão de teste",
    "removeMethod": {
     "messageLine1": "{{identifier}} será removido desta conta.",
     "messageLine2": "Deixará de poder utilizar esta fonte de pagamento e quaisquer subscrições recorrentes que dela dependam deixarão de funcionar.",
     "successMessage": "{{paymentMethod}} foi removido da sua conta.",
     "title": "Remover método de pagamento"
    },
    "title": "Métodos de pagamento"
   },
   "start": {
    "headerTitle__payments": "Pagamentos",
    "headerTitle__plans": "Planos",
    "headerTitle__statements": "Extratos",
    "headerTitle__subscriptions": "Subscrição"
   },
   "statementsSection": {
    "empty": "Sem extratos para apresentar",
    "itemCaption__paidForPlan": "Pago pelo plano {{plan}} {{period}}",
    "itemCaption__payerCredit": "Crédito do saldo da conta",
    "itemCaption__proratedCredit": "Crédito proporcional por utilização parcial da subscrição anterior",
    "itemCaption__subscribedAndPaidForPlan": "Subscrição e pagamento do plano {{plan}} {{period}}",
    "notFound": "Extrato não encontrado",
    "tableHeader__amount": "Montante",
    "tableHeader__date": "Data",
    "title": "Extratos",
    "totalPaid": "Total pago"
   },
   "subscriptionsListSection": {
    "actionLabel__manageSubscription": "Gerir",
    "actionLabel__newSubscription": "Subscrever um plano",
    "actionLabel__switchPlan": "Mudar de plano",
    "overview": "Visão geral",
    "tableHeader__edit": "Editar",
    "tableHeader__plan": "Plano",
    "tableHeader__startDate": "Data de início",
    "title": "Subscrição"
   },
   "subscriptionsSection": {
    "actionLabel__default": "Gerir"
   },
   "switchPlansSection": {
    "title": "Mudar de plano"
   },
   "title": "Faturação"
  },
  "connectedAccountPage": {
   "formHint": "Selecione um fornecedor para associar à sua conta.",
   "formHint__noAccounts": "Não existem fornecedores de conta externos disponíveis.",
   "removeResource": {
    "messageLine1": "{{identifier}} será removido desta conta.",
    "messageLine2": "Não vai conseguir usar esta conta e, quaisquer recursos dependentes dela deixarão de funcionar.",
    "successMessage": "{{connectedAccount}} foi removido da sua conta.",
    "title": "Remover conta associada"
   },
   "socialButtonsBlockButton": "Associar conta {{provider|titleize}}",
   "successMessage": "O fornecedor foi adicionado à sua conta.",
   "title": "Associar uma conta"
  },
  "deletePage": {
   "actionDescription": "Escreva Eliminar conta abaixo para continuar.",
   "confirm": "Eliminar conta",
   "messageLine1": "Tem a certeza de que pretende eliminar a sua conta? Alguns dados associados poderão ser retidos. Para solicitar a eliminação completa de dados, contacte o suporte.",
   "messageLine2": "Esta ação é permanente e irreversível.",
   "title": "Eliminar conta"
  },
  "emailAddressPage": {
   "emailCode": {
    "formHint": "Será enviado um e-mail com um código de verificação para este endereço de e-mail.",
    "formSubtitle": "Insira o código de verificação enviado para {{identifier}}",
    "formTitle": "Código de verificação",
    "resendButton": "Não recebeu um código? Reenviar",
    "successMessage": "O e-mail {{identifier}} foi adicionado à sua conta."
   },
   "emailLink": {
    "formHint": "Será enviado um e-mail com uma ligação de verificação para este endereço de e-mail.",
    "formSubtitle": "Clique na ligação de verificação enviada para {{identifier}}",
    "formTitle": "Ligação de verificação",
    "resendButton": "Não recebeu um código? Reenviar",
    "successMessage": "O e-mail {{identifier}} foi adicionado à sua conta."
   },
   "enterpriseSSOLink": {
    "formButton": "Clique para autenticar",
    "formSubtitle": "Complete a autenticação com {{identifier}}"
   },
   "formHint": "Terá de verificar este endereço de e-mail antes de o poder adicionar à sua conta.",
   "removeResource": {
    "messageLine1": "{{identifier}} será removido desta conta.",
    "messageLine2": "Deixará de poder iniciar sessão com este endereço de e-mail.",
    "successMessage": "{{emailAddress}} foi removido da sua conta.",
    "title": "Remover e-mail"
   },
   "title": "Adicionar e-mail",
   "verifyTitle": "Verificar endereço de e-mail"
  },
  "formButtonPrimary__add": "Adicionar",
  "formButtonPrimary__continue": "Continuar",
  "formButtonPrimary__finish": "Finalizar",
  "formButtonPrimary__remove": "Remover",
  "formButtonPrimary__save": "Guardar",
  "formButtonReset": "Cancelar",
  "mfaPage": {
   "formHint": "Selecione um método para adicionar.",
   "title": "Adicione verificação de duas etapas"
  },
  "mfaPhoneCodePage": {
   "backButton": "Utilizar número existente",
   "primaryButton__addPhoneNumber": "Adicionar número de telemóvel",
   "removeResource": {
    "messageLine1": "{{identifier}} deixará de receber códigos de verificação ao iniciar sessão.",
    "messageLine2": "A sua conta pode ficar menos segura. Tem a certeza de que pretende continuar?",
    "successMessage": "Código SMS de verificação de duas etapas foi removido para {{mfaPhoneCode}}",
    "title": "Remover verificação de duas etapas"
   },
   "subtitle__availablePhoneNumbers": "Selecione um número de telemóvel para registar a verificação em duas etapas por código SMS.",
   "subtitle__unavailablePhoneNumbers": "Não existem números de telemóvel disponíveis para registar a verificação em duas etapas por código SMS.",
   "successMessage1": "Ao iniciar sessão, terá de introduzir um código de verificação enviado para este número de telemóvel como passo adicional.",
   "successMessage2": "Guarde estes códigos de recuperação num local seguro. Se perder o acesso ao seu dispositivo de autenticação, poderá utilizá-los para iniciar sessão.",
   "successTitle": "Verificação por código SMS ativada",
   "title": "Adicionar verificação por SMS"
  },
  "mfaTOTPPage": {
   "authenticatorApp": {
    "buttonAbleToScan__nonPrimary": "Ler código QR em vez disso",
    "buttonUnableToScan__nonPrimary": "Não pode ler o código QR?",
    "infoText__ableToScan": "Configure um novo método de início de sessão no seu autenticador e leia o seguinte código QR para o associar à sua conta.",
    "infoText__unableToScan": "Configure um novo método de início de sessão no seu autenticador e introduza a chave indicada abaixo.",
    "inputLabel__unableToScan1": "Certifique-se de que a opção 'One-time passwords' está ativa e, em seguida, conclua a associação da sua conta.",
    "inputLabel__unableToScan2": "Alternativamente, se o seu autenticador suportar URIs TOTP, também pode copiar a URI completa."
   },
   "removeResource": {
    "messageLine1": "Os códigos de verificação deste autenticador deixarão de ser necessários ao iniciar sessão.",
    "messageLine2": "A sua conta pode ficar menos segura. Tem a certeza de que pretende continuar?",
    "successMessage": "A verificação de duas etapas via autenticador foi removida.",
    "title": "Remover verificação de duas etapas"
   },
   "successMessage": "A verificação de duas etapas está agora ativa. Ao iniciar sessão, terá de introduzir um código de verificação deste autenticador como passo adicional.",
   "title": "Adicionar um autenticador",
   "verifySubtitle": "Insira o código de verificação gerado pelo seu autenticador",
   "verifyTitle": "Código de verificação"
  },
  "mobileButton__menu": "Menu",
  "navbar": {
   "account": "Perfil",
   "apiKeys": "Chaves de API",
   "billing": "Faturação",
   "description": "Gira as informações da sua conta.",
   "security": "Segurança",
   "title": "Conta"
  },
  "passkeyScreen": {
   "removeResource": {
    "messageLine1": "Tem a certeza de que deseja remover este recurso?",
    "title": "Remover Recurso"
   },
   "subtitle__rename": "Altere o nome do recurso, se necessário.",
   "title__rename": "Renomear Recurso"
  },
  "passwordPage": {
   "checkboxInfoText__signOutOfOtherSessions": "Recomenda-se que termine sessão em todos os outros dispositivos que possam ter utilizado a sua palavra-passe antiga.",
   "readonly": "A sua palavra-passe não pode ser editada porque só pode iniciar sessão através da ligação empresarial.",
   "successMessage__set": "A sua palavra-passe foi guardada.",
   "successMessage__signOutOfOtherSessions": "Terminou sessão em todos os outros dispositivos.",
   "successMessage__update": "A sua palavra-passe foi atualizada.",
   "title__set": "Defina a palavra-passe",
   "title__update": "Trocar palavra-passe"
  },
  "phoneNumberPage": {
   "infoText": "Será enviada uma mensagem SMS com uma ligação de verificação para este telemóvel.",
   "removeResource": {
    "messageLine1": "{{identifier}} será removido desta conta.",
    "messageLine2": "Deixará de poder iniciar sessão com este número de telemóvel.",
    "successMessage": "{{phoneNumber}} foi removido da sua conta.",
    "title": "Remover telemóvel"
   },
   "successMessage": "{{identifier}} foi adicionado à sua conta.",
   "title": "Adicionar telemóvel",
   "verifySubtitle": "Introduza o código de verificação enviado para {{identifier}}",
   "verifyTitle": "Verificar número de telemóvel"
  },
  "plansPage": {
   "title": "Planos"
  },
  "profilePage": {
   "fileDropAreaHint": "Carregue uma imagem JPG, PNG, GIF ou WEBP menor que 10MB",
   "imageFormDestructiveActionSubtitle": "Remover imagem",
   "imageFormSubtitle": "Carregar imagem",
   "imageFormTitle": "Imagem de perfil",
   "readonly": "As informações do perfil foram fornecidas pela ligação empresarial e não podem ser editadas.",
   "successMessage": "O perfil foi atualizado.",
   "title": "Atualizar perfil"
  },
  "start": {
   "activeDevicesSection": {
    "destructiveAction": "Terminar sessão",
    "title": "Dispositivos ativos"
   },
   "connectedAccountsSection": {
    "actionLabel__connectionFailed": "Tentar novamente",
    "actionLabel__reauthorize": "Reautorizar agora",
    "destructiveActionTitle": "Remover",
    "primaryButton": "Associar conta",
    "subtitle__disconnected": "Esta conta foi desligada. Clique abaixo para a associar novamente.",
    "subtitle__reauthorize": "Os âmbitos necessários foram atualizados e poderá estar a experienciar funcionalidades limitadas. Reautorize esta aplicação para evitar quaisquer problemas.",
    "title": "Contas conectadas"
   },
   "dangerSection": {
    "deleteAccountButton": "Eliminar conta",
    "title": "Perigo"
   },
   "emailAddressesSection": {
    "destructiveAction": "Remover e-mail",
    "detailsAction__nonPrimary": "Definir como principal",
    "detailsAction__primary": "Completar verificação",
    "detailsAction__unverified": "Completar verificação",
    "primaryButton": "Adicionar um e-mail",
    "title": "Endereços de e-mail"
   },
   "enterpriseAccountsSection": {
    "primaryButton": "Associar conta",
    "title": "Contas corporativas"
   },
   "headerTitle__account": "Conta",
   "headerTitle__security": "Segurança",
   "mfaSection": {
    "backupCodes": {
     "actionLabel__regenerate": "Gerar novos códigos",
     "headerTitle": "Códigos de backup",
     "subtitle__regenerate": "Obter um novo conjunto de códigos de backup seguros. Os códigos de backup anteriores serão excluídos e não poderão ser utilizados novamente.",
     "title__regenerate": "Gerar novos códigos de backup"
    },
    "phoneCode": {
     "actionLabel__setDefault": "Definir como principal",
     "destructiveActionLabel": "Remover telemóvel"
    },
    "primaryButton": "Adicione verificação",
    "title": "Verificação de duas etapas",
    "totp": {
     "destructiveActionTitle": "Remover",
     "headerTitle": "Autenticador"
    }
   },
   "passkeysSection": {
    "menuAction__destructive": "Remover chave de acesso",
    "menuAction__rename": "Renomear chave de acesso",
    "primaryButton": "Adicionar uma chave de acesso",
    "title": "Chaves de Acesso"
   },
   "passwordSection": {
    "primaryButton__setPassword": "Definir palavra-passe",
    "primaryButton__updatePassword": "Atualizar palavra-passe",
    "title": "Palavra-passe"
   },
   "phoneNumbersSection": {
    "destructiveAction": "Remover telemóvel",
    "detailsAction__nonPrimary": "Definir como principal",
    "detailsAction__primary": "Completar verificação",
    "detailsAction__unverified": "Completar verificação",
    "primaryButton": "Adicione um telemóvel",
    "title": "Números de telemóvel"
   },
   "profileSection": {
    "primaryButton": "Guardar alterações",
    "title": "Perfil"
   },
   "usernameSection": {
    "primaryButton__setUsername": "Definir nome de utilizador",
    "primaryButton__updateUsername": "Trocar nome de utilizador",
    "title": "Nome de utilizador"
   },
   "web3WalletsSection": {
    "destructiveAction": "Remover carteira",
    "detailsAction__nonPrimary": "Definir como principal",
    "primaryButton": "Carteiras Web3",
    "title": "Carteiras Web3",
    "web3SelectSolanaWalletScreen": {
     "subtitle": "Selecione uma carteira Solana para ligar à sua conta.",
     "title": "Adicionar uma carteira Solana"
    }
   }
  },
  "usernamePage": {
   "successMessage": "O nome de utilizador foi atualizado.",
   "title__set": "Atualizar nome de utilizador",
   "title__update": "Atualizar nome de utilizador"
  },
  "web3WalletPage": {
   "removeResource": {
    "messageLine1": "{{identifier}} será removido desta conta.",
    "messageLine2": "Não vai conseguir usar esta carteira Web3 para entrar na sua conta.",
    "successMessage": "{{Web3Wallet}} foi removido da sua conta.",
    "title": "Remover carteira Web3"
   },
   "subtitle__availableWallets": "Selecione uma carteira Web3 para associar à sua conta.",
   "subtitle__unavailableWallets": "Não há carteiras Web3 disponíveis.",
   "successMessage": "A carteira foi adicionada à sua conta.",
   "title": "Adicionar carteira Web3",
   "web3WalletButtonsBlockButton": "Associar carteira Web3"
  }
 },
 "web3SolanaWalletButtons": {
  "connect": "Associar com {{walletName}}",
  "continue": "Continuar com {{walletName}}",
  "noneAvailable": "Não foram detetadas carteiras Solana Web3. Instale uma {{ solanaWalletsLink || link(\"wallet extension\") }} com suporte Web3."
 }
};

export const clerk: LocalizationResource = account;
