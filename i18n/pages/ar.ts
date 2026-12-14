import type { LocalizationResource } from "@clerk/nextjs/types";

export { default as messages } from "@/messages/ar.json";

const account = {
 "locale": "ar",
 "actionBlocked": {
  "subtitle": "لأسباب أمنية، تعذّر إكمال هذا الطلب.",
  "title": "تعذّر إكمال هذا الطلب",
  "traceIdLabel": "المرجع"
 },
 "backButton": "الرجوع",
 "badge__activePlan": "نشط",
 "badge__banned": "محظور",
 "badge__canceledEndsAt": "ملغى، ينتهي في {{ date | shortDate('ar') }}",
 "badge__currentPlan": "الخطة الحالية",
 "badge__default": "الأفتراضي",
 "badge__deprovisioned": "أُلغي الوصول",
 "badge__endsAt": "ينتهي في {{ date | shortDate('ar') }}",
 "badge__expired": "منتهٍ",
 "badge__freeTrial": "تجربة مجانية",
 "badge__otherImpersonatorDevice": "جهاز منتحل آخر",
 "badge__pastDueAt": "متأخر منذ {{ date | shortDate('ar') }}",
 "badge__pastDuePlan": "متأخر",
 "badge__primary": "الرئيسي",
 "badge__renewsAt": "يتجدد في {{ date | shortDate('ar') }}",
 "badge__requiresAction": "الإجراء المطلوب",
 "badge__startsAt": "يبدأ في {{ date | shortDate('ar') }}",
 "badge__thisDevice": "هذا الجهاز",
 "badge__trialEndsAt": "تنتهي التجربة في {{ date | shortDate('ar') }}",
 "badge__unverified": "لم يتم التحقق منه",
 "badge__upcomingPlan": "قادم",
 "badge__userDevice": "جهاز المستخدم",
 "badge__you": "أنت",
 "createOrganization": {
  "formButtonSubmit": "أنشاء منظمة",
  "invitePage": {
   "formButtonReset": "تخطي"
  },
  "title": "أنشاء منظمة"
 },
 "dates": {
  "lastDay": "الأمس في {{ date | timeString('ar') }}",
  "next6Days": "{{ date | weekday('en-US','long') }} في {{ date | timeString('ar') }}",
  "nextDay": "غدا في {{ date | timeString('ar') }}",
  "numeric": "{{ date | numeric('ar') }}",
  "previous6Days": "أخر {{ date | weekday('en-US','long') }} في {{ date | timeString('ar') }}",
  "sameDay": "اليوم في {{ date | timeString('ar') }}"
 },
 "dividerText": "أو",
 "footerActionLink__alternativePhoneCodeProvider": "أرسل الرمز عبر SMS بدلاً من ذلك",
 "footerActionLink__useAnotherMethod": "أختر طريقة أخرى",
 "footerPageLink__help": "المساعدة",
 "footerPageLink__privacy": "الخصوصية",
 "footerPageLink__terms": "الشروط",
 "formButtonPrimary": "متابعة",
 "formButtonPrimary__verify": "تحقق",
 "formFieldAction__forgotPassword": "نسيت كلمة المرور؟",
 "formFieldAction__hidePassword": "إخفاء كلمة المرور",
 "formFieldAction__showPassword": "إظهار كلمة المرور",
 "formFieldError__matchingPasswords": "كلمة المرور مطابقة",
 "formFieldError__notMatchingPasswords": "كلمة المرور لا تتطابق",
 "formFieldError__verificationLinkExpired": "صلاحية رمز التأكيد أنتهت. يرجى طلب رابط جديد",
 "formFieldHintText__optional": "إختياري",
 "formFieldHintText__slug": "(slug) هو معرف يمكن قراءته بواسطة الإنسان ويجب أن يكون فريدًا. غالبًا ما يتم استخدامه في الروابط الإلكترونية.",
 "formFieldInputPlaceholder__apiKeyDescription": "اشرح سبب إنشاء هذا المفتاح",
 "formFieldInputPlaceholder__apiKeyExpirationDate": "اختر التاريخ",
 "formFieldInputPlaceholder__apiKeyName": "أدخل اسم المفتاح السري",
 "formFieldInputPlaceholder__backupCode": "أدخل رمز النسخ الاحتياطي",
 "formFieldInputPlaceholder__confirmDeletionUserAccount": "حذف الحساب",
 "formFieldInputPlaceholder__emailAddress": "أدخل بريدك الإلكتروني",
 "formFieldInputPlaceholder__emailAddress_username": "أدخل البريد الإلكتروني أو اسم المستخدم",
 "formFieldInputPlaceholder__emailAddresses": "أدخل أو لصق عنوان بريد إلكتروني واحد أو أكثر ، مفصولة بمسافات أو فواصل",
 "formFieldInputPlaceholder__firstName": "الاسم الأول",
 "formFieldInputPlaceholder__lastName": "اسم العائلة",
 "formFieldInputPlaceholder__organizationDomain": "example.com",
 "formFieldInputPlaceholder__organizationDomainEmailAddress": "you@example.com",
 "formFieldInputPlaceholder__organizationName": "اسم المؤسسة",
 "formFieldInputPlaceholder__organizationSlug": "my-org",
 "formFieldInputPlaceholder__password": "أدخل كلمة المرور",
 "formFieldInputPlaceholder__phoneNumber": "أدخل رقم هاتفك",
 "formFieldInputPlaceholder__signUpPassword": "أنشئ كلمة مرور",
 "formFieldInputPlaceholder__username": "أدخل اسم المستخدم",
 "formFieldInput__emailAddress_format": "مثال على الصيغة: name@example.com",
 "formFieldLabel__apiKey": "مفتاح API",
 "formFieldLabel__apiKeyDescription": "الوصف",
 "formFieldLabel__apiKeyExpiration": "الانتهاء",
 "formFieldLabel__apiKeyName": "اسم المفتاح السري",
 "formFieldLabel__automaticInvitations": "تمكين الدعوة الأوتماتكية لهذا النطاق",
 "formFieldLabel__backupCode": "الرمز الأحتياطي",
 "formFieldLabel__confirmDeletion": "تأكيد",
 "formFieldLabel__confirmPassword": "تأكيد كلمة المرور",
 "formFieldLabel__currentPassword": "كلمة المرور الحالية",
 "formFieldLabel__emailAddress": "العنوان الإلكتروني",
 "formFieldLabel__emailAddress_username": "العنوان الإلكتروني أو اسم المستخدم",
 "formFieldLabel__emailAddresses": "العناوين الإلكترونية",
 "formFieldLabel__firstName": "الاسم الأول",
 "formFieldLabel__lastName": "الاسم الأخير",
 "formFieldLabel__newPassword": "كلمة المرور الجديدة",
 "formFieldLabel__organizationDomain": "النطاق",
 "formFieldLabel__organizationDomainDeletePending": "حذف الدعوات والأقتراحات المعلقة",
 "formFieldLabel__organizationDomainEmailAddress": "عنوان البريد الإلكتروني للتحقق",
 "formFieldLabel__organizationDomainEmailAddressDescription": "أدخل البريد الإلكتروني الخاص بالنطاق للحصول على  الرمز والتحقق من النطاق",
 "formFieldLabel__organizationName": "اسم المنظمة",
 "formFieldLabel__organizationSlug": "رابط المنظمة",
 "formFieldLabel__passkeyName": "اسم مفتاح المرور (Passkey)",
 "formFieldLabel__password": "كلمة المرور",
 "formFieldLabel__phoneNumber": "رقم الجوال",
 "formFieldLabel__role": "دور",
 "formFieldLabel__signOutOfOtherSessions": "تسجيل الخروج من جميع الأجهزة",
 "formFieldLabel__username": "اسم المستخدم",
 "identityPreviewEditButton__emailAddress": "تعديل البريد الإلكتروني",
 "identityPreviewEditButton__identifier": "تعديل المعرّف",
 "identityPreviewEditButton__phoneNumber": "تعديل رقم الهاتف",
 "lastAuthenticationStrategy": "آخر استخدام",
 "maintenanceMode": "نحن نقوم بعمل بعض التعديلات في الوقت الحالي. سوف نعود في غضون دقائق قليلة",
 "membershipRole__admin": "المسؤول",
 "membershipRole__basicMember": "عضو",
 "membershipRole__guestMember": "ضيف",
 "paginationButton__next": "التالي",
 "paginationButton__previous": "السابق",
 "paginationRowText__displaying": "عرض",
 "paginationRowText__of": "من",
 "reverification": {
  "alternativeMethods": {
   "actionLink": "الحصول على مساعدة",
   "actionText": "ليس لديك أي من هذه الخيارات؟",
   "blockButton__backupCode": "استخدام رمز نسخ احتياطي",
   "blockButton__emailCode": "إرسال رمز إلى {{identifier}} عبر البريد الإلكتروني",
   "blockButton__passkey": "استخدام مفتاح المرور",
   "blockButton__password": "المتابعة بكلمة المرور",
   "blockButton__phoneCode": "إرسال رمز SMS إلى {{identifier}}",
   "blockButton__totp": "استخدام تطبيق المصادقة",
   "getHelp": {
    "blockButton__emailSupport": "مراسلة الدعم",
    "content": "إذا واجهت صعوبة في التحقق من حسابك، فراسلنا عبر البريد الإلكتروني، وسنعمل معك على استعادة الوصول في أقرب وقت ممكن.",
    "title": "الحصول على مساعدة"
   },
   "subtitle": "هل تواجه مشكلة؟ يمكنك استخدام أي من هذه الطرق للتحقق.",
   "title": "استخدام طريقة أخرى"
  },
  "backupCodeMfa": {
   "subtitle": "أدخل رمز النسخ الاحتياطي الذي تلقّيته عند إعداد التحقق بخطوتين",
   "title": "أدخل رمز نسخ احتياطي"
  },
  "emailCode": {
   "formTitle": "رمز التحقق",
   "resendButton": "لم تستلم الرمز؟ إعادة الإرسال",
   "subtitle": "أدخل الرمز المرسل إلى بريدك الإلكتروني للمتابعة",
   "title": "مطلوب التحقق"
  },
  "noAvailableMethods": {
   "message": "تعذّر إجراء التحقق. لم يتم إعداد أي عامل مصادقة مناسب",
   "subtitle": "حدث خطأ",
   "title": "تعذّر التحقق من حسابك"
  },
  "passkey": {
   "blockButton__passkey": "استخدام مفتاح المرور",
   "subtitle": "استخدام مفتاح المرور يؤكد هويتك. قد يطلب جهازك بصمة الإصبع أو الوجه أو قفل الشاشة.",
   "title": "استخدام مفتاح المرور"
  },
  "password": {
   "actionLink": "استخدام طريقة أخرى",
   "subtitle": "أدخل كلمة المرور الحالية للمتابعة",
   "title": "مطلوب التحقق"
  },
  "phoneCode": {
   "formTitle": "رمز التحقق",
   "resendButton": "لم تستلم الرمز؟ إعادة الإرسال",
   "subtitle": "أدخل الرمز المرسل إلى هاتفك للمتابعة",
   "title": "مطلوب التحقق"
  },
  "phoneCodeMfa": {
   "formTitle": "رمز التحقق",
   "resendButton": "لم تستلم الرمز؟ إعادة الإرسال",
   "subtitle": "أدخل الرمز المرسل إلى هاتفك للمتابعة",
   "title": "مطلوب التحقق"
  },
  "totpMfa": {
   "formTitle": "رمز التحقق",
   "subtitle": "أدخل الرمز الذي يُنشئه تطبيق المصادقة للمتابعة",
   "title": "مطلوب التحقق"
  }
 },
 "searchInput": {
  "action__clear": "مسح البحث"
 },
 "signIn": {
  "accountSwitcher": {
   "action__addAccount": "إضافة حساب",
   "action__signOutAll": "تسجيل الخروج من جميع الحسابات",
   "subtitle": "قم بإختيار الحساب الذي تريد المتابعة به",
   "title": "إختر حساب"
  },
  "alternativeMethods": {
   "actionLink": "الحصول على المساعدة",
   "actionText": "لا تملك اي من هؤلاء?",
   "blockButton__backupCode": "استخدم رمز النسخ الاحتياطي",
   "blockButton__emailCode": "رمز البريد الإلكتروني ل  {{identifier}}",
   "blockButton__emailLink": "رابط البريد الإلكتروني ل {{identifier}}",
   "blockButton__passkey": "تسجيل الدخول بمفتاح المرور الخاص بك",
   "blockButton__password": "تسجيل الدخول بكلمة السر الخاصة بك",
   "blockButton__phoneCode": "أرسال رسالة نصية ل{{identifier}}",
   "blockButton__totp": "استخدم تطبيق المصادقة الخاص بك",
   "getHelp": {
    "blockButton__emailSupport": "بريد الدعم الفني",
    "content": "إذا كنت تواجه صعوبة في تسجيل الدخول إلى حسابك ، راسلنا عبر البريد الإلكتروني وسنعمل معك لاستعادة الوصول في أقرب وقت ممكن.",
    "title": "الحصول على المساعدة"
   },
   "subtitle": "تواجه مشكلة؟ تستطيع استخدام أي من هذه الطرق لتسجيل الدخول",
   "title": "أستخدام طريقة أخرى"
  },
  "alternativePhoneCodeProvider": {
   "formTitle": "رمز التحقق",
   "resendButton": "لم تستلم الرمز؟ إعادة الإرسال",
   "subtitle": "للمتابعة إلى Openscholar",
   "title": "تحقق من {{provider}}"
  },
  "backupCodeMfa": {
   "subtitle": "للمتابعة إلى Openscholar",
   "title": "أدخل الرمز الأحتياطي"
  },
  "emailCode": {
   "formTitle": "رمز التحقق",
   "resendButton": "لم يصلك اي رمز؟ حاول مرة أخرى.",
   "subtitle": "للمتابعة إلى Openscholar",
   "title": "التحقق من البريد الإلكتروني"
  },
  "emailCodeMfa": {
   "formTitle": "التحقق من البريد الإلكتروني",
   "resendButton": "لم يصلك اي رمز؟ حاول مرة أخرى.",
   "subtitle": "للمتابعة إلى Openscholar",
   "title": "التحقق من البريد الإلكتروني"
  },
  "emailLink": {
   "clientMismatch": {
    "subtitle": "للمتابعة, قم بفتح رابط التحقق عبر نفس الجهاز والمتصفح الذي انشأت محاولة تسجيل الدخول منه",
    "title": "رابط التحقق غير صالح على هذا الجهاز"
   },
   "expired": {
    "subtitle": "ارجع إلى علامة التبويب الرئيسية للمتابعة.",
    "title": "انتهت صلاحية رابط التحقق هذا."
   },
   "failed": {
    "subtitle": "ارجع إلى علامة التبويب الرئيسية للمتابعة.",
    "title": "رابط التحقق هذا غير صالح"
   },
   "formSubtitle": "أستعمل رابط التحقق المرسل إلى بريدك الإلكتروني",
   "formTitle": "رابط التحقق",
   "loading": {
    "subtitle": "ستتم إعادة توجيهك قريبًا",
    "title": "تسجيل الدخول..."
   },
   "resendButton": "لم يصلك الرابط؟ حاول مرة أخرى",
   "subtitle": "للمتابعة إلى Openscholar",
   "title": "التحقق من البريد الإلكتروني",
   "unusedTab": {
    "title": "يمكنك أغلاق هذه النافذة"
   },
   "verified": {
    "subtitle": "سيتم أعادة توجيهك في لحظات",
    "title": "تم تسجيل الحساب بنجاح"
   },
   "verifiedSwitchTab": {
    "subtitle": "ارجع إلى علامة التبويب الرئيسية للمتابعة",
    "subtitleNewTab": "ارجع إلى علامة التبويب المفتوحة حديثًا للمتابعة",
    "titleNewTab": "تم تسجيل الدخول في علامة تبويب أخرى"
   },
   "verifiedTransferable": {
    "subtitle": "ارجع إلى علامة التبويب الأصلية للمتابعة",
    "title": "تم التحقق من البريد الإلكتروني"
   }
  },
  "emailLinkMfa": {
   "formSubtitle": "استخدم رابط التحقق المرسل إلى بريدك الإلكتروني",
   "resendButton": "لم تستلم الرابط؟ إعادة الإرسال",
   "subtitle": "للمتابعة إلى Openscholar",
   "title": "تحقق من بريدك الإلكتروني"
  },
  "enterpriseConnections": {
   "subtitle": "اختر حساباً مؤسسياً للمتابعة.",
   "title": "اختر حساباً"
  },
  "enterpriseSSO": {
   "formButtonPrimary": "المتابعة عبر SSO"
  },
  "forgotPassword": {
   "formTitle": "رمز تحقق لإعادة تعيين كلمة المرور",
   "resendButton": "لم يصلك أي رمز؟ حاول مرة أخرى.",
   "subtitle": "لأعادة تعيين كلمة المرور",
   "subtitle_email": "أولاً, قم بإدخال الرمز المرسل إلى الايميل الخاص بك",
   "subtitle_phone": "أولاً, قم بإدخال الرمز المرسل إلى رقم الهاتف الخاص بك",
   "title": "إعادة تعيين كلمة المرور"
  },
  "forgotPasswordAlternativeMethods": {
   "blockButton__resetPassword": "إعادة تعيين كلمة المرور",
   "label__alternativeMethods": "أو سجل الدخول بطريقة أخرى",
   "title": "نسيت كلمة المرور؟"
  },
  "newDeviceVerificationNotice": "أنت تسجل الدخول من جهاز جديد. نحن نطلب التحقق للحفاظ على أمان حسابك.",
  "noAvailableMethods": {
   "message": "لا يمكن متابعة تسجيل الدخول. لا يوجد وسيلة مصادقة متاحة.",
   "subtitle": "حدث خطأ",
   "title": "لا يمكن تسجيل الدخول"
  },
  "passkey": {
   "subtitle": "يؤدي استخدام مفتاح المرور الخاص بك إلى تأكيد هويتك. جهازك الخاص قد يقوم بسؤالك عن بصمة الإصبع, او معرف الوجة او كلمة مرور قفل الشاشة",
   "title": "إستخدم مفتاح المرور"
  },
  "password": {
   "actionLink": "أستعمل طريقة أخرى",
   "subtitle": "للمتابعة إلى Openscholar",
   "title": "ادخل كلمة المرور"
  },
  "passwordCompromised": {
   "title": "كلمة المرور مُعرّضة للخطر"
  },
  "passwordPwned": {
   "title": "كلمة المرور غير آمنة"
  },
  "passwordUntrusted": {
   "title": "كلمة المرور غير موثوقة"
  },
  "phoneCode": {
   "formTitle": "رمز التحقق",
   "resendButton": "لم يصلك الرمز؟ حاول مرة أخرى",
   "subtitle": "للمتابعة إلى Openscholar",
   "title": "تحقق من هاتفك"
  },
  "phoneCodeMfa": {
   "formTitle": "رمز التحقق",
   "resendButton": "لم يصلك الرمز؟ حاول مرة أخرى",
   "subtitle": "للمتابعة، يرجى إدخال رمز التحقق المرسل إلى هاتفك",
   "title": "تحقق من هاتفك"
  },
  "protectCheck": {
   "loading": "جارٍ التحميل…",
   "retryButton": "حاول مرة أخرى",
   "subtitle": "يُرجى الانتظار بينما نتحقق من طلبك.",
   "title": "جارٍ التحقق من طلبك"
  },
  "resetPassword": {
   "formButtonPrimary": "أعادة تعيين كلمة المرور",
   "requiredMessage": "يوجد حساب بالفعل بهذا البريد الإلكتروني لم يتم التحقق منه. الرجاء أعادة تعيين كلمة المرور لتأمين حسابك",
   "successMessage": "تم تغيير كلمة المرور بنجاح. يتم تسجيل الدخول الرجاء الأنتظار قليلا.",
   "title": "أعادة تعيين كلمة المرور"
  },
  "resetPasswordMfa": {
   "detailsLabel": "نريد التحقق من هويتك قبل أعادة تعيين كلمة المرور"
  },
  "ssoBypass": {
   "actionLink": "لا يمكنك استخدام SSO؟",
   "code": {
    "resendButton": "لم تستلم الرمز؟ إعادة الإرسال",
    "subtitle": "للمتابعة إلى Openscholar",
    "title": "تحقق من بريدك الإلكتروني"
   },
   "notice": "مؤسستك تشترط تسجيل الدخول الموحد. ستُسجَّل المتابعة بدونه."
  },
  "start": {
   "actionLink": "إنشاء حساب جديد",
   "actionLink__join_waitlist": "الانضمام إلى قائمة الانتظار",
   "actionLink__use_email": "استخدم البريد الإلكتروني",
   "actionLink__use_email_username": "استخدم البريد الإلكتروني أو اسم المستخدم",
   "actionLink__use_passkey": "استخدم مفتاح المرور بدلاً من ذلك",
   "actionLink__use_phone": "استخدم رقم الجوال",
   "actionLink__use_username": "استخدم اسم المستخدم",
   "actionText": "ليس لديك حساب؟",
   "actionText__join_waitlist": "تريد وصولاً مبكراً؟",
   "alternativePhoneCodeProvider": {
    "actionLink": "استخدام طريقة أخرى",
    "label": "رقم هاتف {{provider}}",
    "subtitle": "أدخل رقم هاتفك لتلقي رمز التحقق عبر {{provider}}.",
    "title": "سجّل الدخول إلى Openscholar عبر {{provider}}"
   },
   "subtitle": "سجّل الدخول للوصول إلى عمليات البحث والمكتبة وعمليات الفرز.",
   "title": "تسجيل الدخول",
   "titleCombined": "المتابعة إلى Openscholar",
   "subtitleCombined": "سجّل الدخول للوصول إلى عمليات البحث والمكتبة وعمليات الفرز."
  },
  "totpMfa": {
   "formTitle": "رمز التحقق",
   "subtitle": "للمتابعة، يرجى إدخال رمز التحقق الذي تم إنشاؤه بواسطة تطبيق المصادقة الخاص بك",
   "title": "نظام التحقق بخطوتين"
  },
  "web3Solana": {
   "subtitle": "حدد محفظة أدناه لتسجيل الدخول",
   "title": "تسجيل الدخول باستخدام Solana"
  }
 },
 "signInEnterPasswordTitle": "إدخل كلمة المرور",
 "signUp": {
  "alternativePhoneCodeProvider": {
   "resendButton": "لم تستلم الرمز؟ إعادة الإرسال",
   "subtitle": "أدخل رمز التحقق المرسل إلى {{provider}}",
   "title": "تحقق من {{provider}}"
  },
  "continue": {
   "actionLink": "تسجيل الدخول",
   "actionText": "ليس لديك حساب؟",
   "subtitle": "للمتابعة إلى Openscholar",
   "title": "املأ الحقول المفقودة"
  },
  "emailCode": {
   "formSubtitle": "أدخل رمز التحقق المرسل إلى بريدك الإلكتروني",
   "formTitle": "رمز التحقق",
   "resendButton": "لم يصلك الرمز؟ حاول مرة أخرى",
   "subtitle": "للمتابعة إلى Openscholar",
   "title": "تحقق من بريدك الإلكتروني"
  },
  "emailLink": {
   "clientMismatch": {
    "subtitle": "للمتابعة، افتح رابط التحقق على الجهاز والمتصفح الذي أنشأت محاولة عملية التسجيل منه",
    "title": "رابط التحقق غير صالح على هذا الجهاز"
   },
   "formSubtitle": "أستعمل رابط التحقق المرسل إلى بريدك الإلكتروني",
   "formTitle": "رابط التحقق",
   "loading": {
    "title": "إنشاء حساب..."
   },
   "resendButton": "لم يصلك الرابط؟ حاول مرة أخرى",
   "subtitle": "للمتابعة إلى Openscholar",
   "title": "التحقق من البريد الإلكتروني",
   "verified": {
    "title": "تم تسجيل الحساب بنجاح"
   },
   "verifiedSwitchTab": {
    "subtitle": "ارجع إلى علامة التبويب المفتوحة حديثًا للمتابعة",
    "subtitleNewTab": "ارجع إلى علامة التبويب السابقة للمتابعة",
    "title": "تم التحقق بنجاح من البريد الإلكتروني"
   }
  },
  "enterpriseConnections": {
   "subtitle": "اختر حساباً مؤسسياً للمتابعة.",
   "title": "اختر حساباً"
  },
  "legalConsent": {
   "checkbox": {
    "label__onlyPrivacyPolicy": "أوافق على {{ privacyPolicyLink || link(\"سياسة الخصوصية\") }}",
    "label__onlyTermsOfService": "أوافق على {{ termsOfServiceLink || link(\"شروط الخدمة\") }}",
    "label__termsOfServiceAndPrivacyPolicy": "أوافق على {{ termsOfServiceLink || link(\"شروط الخدمة\") }} و{{ privacyPolicyLink || link(\"سياسة الخصوصية\") }}"
   },
   "continue": {
    "subtitle": "يُرجى قراءة الشروط وقبولها للمتابعة",
    "title": "الموافقة القانونية"
   }
  },
  "phoneCode": {
   "formSubtitle": "أدخل رمز التحقق المرسل إلى هاتفك",
   "formTitle": "رمز التحقق",
   "resendButton": "لم يصلك الرمز؟ حاول مرة أخرى",
   "subtitle": "للمتابعة إلى Openscholar",
   "title": "تحقق من هاتفك"
  },
  "protectCheck": {
   "loading": "جارٍ التحميل…",
   "retryButton": "حاول مرة أخرى",
   "subtitle": "يُرجى الانتظار بينما نتحقق من طلبك.",
   "title": "جارٍ التحقق من طلبك"
  },
  "restrictedAccess": {
   "actionLink": "تسجيل الدخول",
   "actionText": "لديك حساب بالفعل؟",
   "blockButton__emailSupport": "مراسلة الدعم",
   "blockButton__joinWaitlist": "الانضمام إلى قائمة الانتظار",
   "subtitle": "التسجيل معطّل حالياً. إذا كنت تعتقد أن لديك حق الوصول، فيُرجى التواصل مع الدعم.",
   "subtitleWaitlist": "التسجيل معطّل حالياً. لتكون أول من يعلم عند إطلاقنا، انضم إلى قائمة الانتظار.",
   "title": "الوصول مقيّد"
  },
  "start": {
   "actionLink": "تسجيل الدخول",
   "actionLink__use_email": "استخدام البريد الإلكتروني بدلاً من ذلك",
   "actionLink__use_phone": "استخدام الهاتف بدلاً من ذلك",
   "actionText": "لديك حساب بالفعل؟",
   "alternativePhoneCodeProvider": {
    "actionLink": "استخدام طريقة أخرى",
    "label": "رقم هاتف {{provider}}",
    "subtitle": "أدخل رقم هاتفك لتلقي رمز التحقق عبر {{provider}}.",
    "title": "أنشئ حساباً في Openscholar عبر {{provider}}"
   },
   "subtitle": "مجاني خلال إصدار ألفا العام. لا حاجة إلى بطاقة.",
   "subtitleCombined": "مجاني خلال إصدار ألفا العام. لا حاجة إلى بطاقة.",
   "title": "أنشاء حساب جديد",
   "titleCombined": "أنشاء حساب جديد"
  },
  "web3Solana": {
   "subtitle": "حدد محفظة أدناه للتسجيل",
   "title": "التسجيل باستخدام Solana"
  }
 },
 "socialButtonsBlockButton": "للمتابعة مع {{provider|titleize}}",
 "socialButtonsBlockButtonManyInView": "{{provider|titleize}}",
 "unstable__errors": {
  "action_blocked": "تعذّر إكمال هذا الإجراء. يُرجى المحاولة لاحقاً، أو التواصل مع الدعم إذا استمرت المشكلة.",
  "already_a_member_in_organization": "{{email}} عضو بالفعل في المؤسسة.",
  "api_key_name_already_exists": "اسم مفتاح API موجود بالفعل.",
  "api_key_usage_exceeded": "لقد وصلت إلى حد الاستخدام. يمكنك إزالة الحد بالترقية إلى خطة مدفوعة.",
  "avatar_file_size_exceeded": "حجم الملف يتجاوز الحد الأقصى البالغ 10 ميغابايت. يرجى اختيار ملف أصغر.",
  "avatar_file_type_invalid": "نوع الملف غير مدعوم. يرجى تحميل صورة بصيغة JPG أو PNG أو GIF أو WEBP.",
  "captcha_invalid": "لا يمكن تسجيل الحساب بسبب مشاكل تحقق أمنية. الرجاء تحديث الصفحة للمحاولة مرة أخرى أو تواصل معنا للمزيد من المساعدة",
  "captcha_unavailable": "التسجيل غير ناجح بسبب فشل التحقق من صحة الروبوت. يُرجى تحديث الصفحة للمحاولة مرة أخرى أو التواصل مع فريق الدعم للحصول على مزيد من المساعدة",
  "form_code_incorrect": "الرمز غير صحيح",
  "form_email_address_blocked": "خدمات البريد الإلكتروني المؤقتة غير مدعومة. يرجى استخدام عنوان بريدك الإلكتروني العادي لإنشاء حساب.",
  "form_identifier_exists__email_address": "تم إستخدام البريد الإلكتروني هذا. يرجى المحاولة مرة أخرى",
  "form_identifier_not_found": "لم يتم العثور على حساب بهذه التفاصيل",
  "form_new_password_matches_current": "لا يمكن أن تكون كلمة المرور الجديدة مطابقة لكلمة المرور الحالية.",
  "form_param_format_invalid": "التنسيق غير صالح.",
  "form_param_format_invalid__email_address": "يجب أستعمال بريد إلكتروني صالح",
  "form_param_nil": "هذا الحقل مطلوب.",
  "form_password_incorrect": "كلمة المرور غير صحيحة. حاول مرة أخرى أو استخدم طريقة أخرى.",
  "form_password_length_too_short": "كلمة المرور قصيرة جداً. يجب أن تتكون من 8 أحرف على الأقل.",
  "form_password_matches_identifier": "لا يمكن أن تكون كلمة المرور مطابقة لبريدك الإلكتروني أو رقم هاتفك أو اسم المستخدم. لأمان حسابك، يُرجى استخدام كلمة مرور مختلفة.",
  "form_password_not_strong_enough": "كلمة المرور ليست قوية",
  "form_password_or_identifier_incorrect": "كلمة المرور أو عنوان البريد الإلكتروني غير صحيح. حاول مرة أخرى أو استخدم طريقة أخرى.",
  "form_password_pwned": "لا يمكن أستعمال كلمة السر هذه لانها غير أمنة, الرجاء اختيار كلمة مرور أخرى",
  "form_password_pwned__sign_in": "لا يمكن أستعمال كلمة السر هذه لانها غير أمنة, الرجاء اختيار كلمة مرور أخرى",
  "form_password_untrusted__sign_in": "قد تكون كلمة المرور مُعرّضة للخطر. لحماية حسابك، يُرجى المتابعة بطريقة تسجيل دخول بديلة. سيُطلب منك إعادة تعيين كلمة المرور بعد تسجيل الدخول.",
  "form_password_validation_failed": "كلمة مرور خاطئة",
  "form_username_invalid_length": "يجب أن يتراوح طول اسم المستخدم بين {{min_length}} و{{max_length}} حرفاً.",
  "form_username_needs_non_number_char": "يجب أن يحتوي اسم المستخدم على حرف واحد على الأقل غير رقمي.",
  "identification_deletion_failed": "لا يمكن حذف هويتك الآخيرة ",
  "insufficient_seats_change_plan": "لا تملك مؤسستك عدداً كافياً من المقاعد لدعوة العدد المطلوب من الأعضاء. يُرجى التغيير إلى خطة تدعم عدد الأعضاء الذين تحاول دعوتهم.",
  "insufficient_seats_contact_support": "لا تملك مؤسستك عدداً كافياً من المقاعد لدعوة العدد المطلوب من الأعضاء. يُرجى التواصل مع الدعم.",
  "not_allowed_access": "لا يُسمح بالتسجيل باستخدام عنوان البريد الإلكتروني أو رقم الهاتف. قد يكون ذلك بسبب استخدام \"+\" أو \"=\" أو \"#\" أو \".\" في عنوان بريدك الإلكتروني، أو استخدام نطاق متصل بخدمة بريد إلكتروني مؤقتة، أو حظرك بشكل صريح. إذا كنت تعتقد أن هذا خطأ، يُرجى التواصل مع الدعم.",
  "oauth_access_denied": "لم تمنح الإذن بالوصول إلى حسابك.",
  "organization_membership_quota_exceeded": "لقد بلغت الحد الأقصى لعضويات المؤسسات، بما في ذلك الدعوات المعلّقة.",
  "organization_not_found_or_unauthorized": "لم تعد عضواً في هذه المؤسسة. يُرجى اختيار مؤسسة أخرى أو إنشاء واحدة.",
  "organization_not_found_or_unauthorized_with_create_organization_disabled": "لم تعد عضواً في هذه المؤسسة. يُرجى اختيار مؤسسة أخرى.",
  "passkey_already_exists": "تم تسجيل مفتاح المرور مسبقاً مع هذا الجهاز",
  "passkey_not_supported": "مفاتيح المرور غير مدعومة على هذا الجهاز",
  "passkey_pa_not_supported": "يتطلب التسجيل أداة مصادقة النظام الأساسي ولكن الجهاز لا يدعمها",
  "passkey_registration_cancelled": "تم إلغاء تسجيل مفتاح المرور أو انتهت مهلته",
  "passkey_retrieval_cancelled": "تم إلغاء تسجيل مفتاح المرور أو انتهت مهلته",
  "passwordComplexity": {
   "maximumLength": "أقل من {{length}} حروف",
   "minimumLength": "{{length}} حروف أو أكثر",
   "requireLowercase": "حرف صغير",
   "requireNumbers": "رقم",
   "requireSpecialCharacter": "حرف خاص",
   "requireUppercase": "حرف كبير",
   "sentencePrefix": "كلمة السر يجب أن تحتوي على"
  },
  "protect_check_execution_failed": "لم يكتمل التحقق. يُرجى المحاولة مرة أخرى.",
  "protect_check_invalid_script": "تعذّر تحميل التحقق. يُرجى التواصل مع الدعم إذا استمرت المشكلة.",
  "protect_check_invalid_sdk_url": "تعذّر بدء التحقق. يُرجى التواصل مع الدعم.",
  "protect_check_required": "يحتاج تسجيل الدخول هذا إلى خطوة تحقق إضافية لا يمكن عرضها هنا. يُرجى المحاولة مرة أخرى أو استخدام طريقة تسجيل دخول مختلفة.",
  "protect_check_script_load_failed": "تعذّر تحميل التحقق. قد يكون السبب مشكلة في الشبكة أو سياسة أمان المحتوى (CSP) التي تحظر نص التحقق. يُرجى المحاولة مرة أخرى أو التواصل مع الدعم.",
  "protect_check_timed_out": "لم يكتمل التحقق في الوقت المحدد. يُرجى المحاولة مرة أخرى.",
  "protect_check_unsupported_environment": "التحقق غير مدعوم في هذه البيئة. يُرجى المتابعة في متصفح قياسي أو التواصل مع الدعم.",
  "session_exists": "لقد قمت بتسجيل الدخول بالفعل",
  "sso_bypass_domain_not_served": "تعذّرت إضافة هذا العضو لأن بريده الإلكتروني غير مشمول بأي اتصال.",
  "ticket_expired_code": "انتهت صلاحية هذا الرابط. يُرجى البدء من جديد أو طلب رابط جديد.",
  "ticket_invalid_code": "لم يعد هذا الرابط صالحاً أو سبق استخدامه. يُرجى البدء من جديد أو طلب رابط جديد.",
  "too_many_requests": "طلبات كثيرة جدًا. يرجى المحاولة مرة أخرى بعد قليل.",
  "too_many_unverified_identifications": "توجد عمليات تحقق كثيرة معلّقة في هذا الحساب. أزل بريداً إلكترونياً أو رقم هاتف أو محفظة غير موثّقة لم تعد بحاجة إليها، أو انتظر بضع دقائق حتى تنتهي صلاحية إعداد مفتاح المرور غير المكتمل، ثم حاول مرة أخرى.",
  "verification_expired": "انتهت صلاحية هذا التحقق. يرجى المحاولة مرة أخرى.",
  "verification_failed": "محاولات فاشلة كثيرة جدًا. حاول مرة أخرى بالطريقة نفسها أو بطريقة أخرى.",
  "web3_missing_identifier": "تعذّر العثور على إضافة محفظة Web3. يُرجى تثبيت إحداها للمتابعة.",
  "web3_signature_request_rejected": "لقد رفضت طلب التوقيع. يرجى المحاولة مرة أخرى للمتابعة.",
  "web3_solana_signature_generation_failed": "حدث خطأ أثناء إنشاء التوقيع. يرجى المحاولة مرة أخرى للمتابعة.",
  "zxcvbn": {
   "couldBeStronger": "كلمة مرورك سليمة من الأفضل ان تكون اقوى. الرجاء أضافة حروف أكثر",
   "goodPassword": "كلمة مرورك طابقت جميع المتطلبات الازمة",
   "notEnough": "كلمة المرور ليست قوية",
   "suggestions": {
    "allUppercase": "أستعمل حروف كبيرة لبعض الحروف وليس كلها.",
    "anotherWord": "أضف المزيد من الكلمات الأقل شيوعًا.",
    "associatedYears": "تجنب السنوات المرتبطة بك.",
    "capitalization": "أستعمل حروف كبيرة لأكثر من حرف غير الحرف الأول",
    "dates": "تجنب التواريخ والسنوات المرتبطة بك.",
    "l33t": "تجنب بدائل الحروف التي يمكن التنبؤ بها مثل \"a\" ل \"@\" ",
    "longerKeyboardPattern": "أستخدم أنماط أكثر وقم بتغيير أتجاه الكتابة في لوحة المفاتيح عدة مرات",
    "noNeed": "يمكنك إنشاء كلمات مرور قوية دون استخدام الرموز أو الأرقام أو الأحرف الكبيرة.",
    "pwned": "إذا كنت تستخدم كلمة المرور هذه في مكان آخر ، فيجب عليك تغييرها.",
    "recentYears": "تجنب السنوات الأخيرة.",
    "repeated": "تجنب الكلمات والحروف المتكررة.",
    "reverseWords": "تجنب التهجئات العكسية للكلمات الشائعة.",
    "sequences": "تجنب تسلسل الأحرف الشائعة.",
    "useWords": "استخدم كلمات متعددة ، ولكن تجنب العبارات الشائعة."
   },
   "warnings": {
    "common": "كلمة السر هذه شائعة في الأستخدام",
    "commonNames": "من السهل تخمين الأسماء والألقاب الشائعة",
    "dates": "من السهل تخمين التواريخ",
    "extendedRepeat": "من السهل تخمين أنماط الحروف المتكررة مثل \"abcabcabc\"",
    "keyPattern": "من السهل تخمين أنماط لوحة المفاتيح الصغيرة",
    "namesByThemselves": "من السهل تخمين الأسم الأول أو اللقب",
    "pwned": "كلمة المرور الخاص بك تم أختراقها والكشف عنها في الأنترنت",
    "recentYears": "من السهل تخمين السنوات الحديثة",
    "sequences": "من السهل تخمين أنماط الحروف العامة أو الهجائية مثل \"abc\" ",
    "similarToCommon": "كلمة السر هذه مشابهة لكلمات السر الشائعة في الأستخدام",
    "simpleRepeat": "من السهل تخمين الحروف المكررة مثل \"aaa\"",
    "straightRow": "من السهل تخمين الحروف الموجودة على نفس السطر في لوحة المفاتيح",
    "topHundred": "كلمة السر هذه مستخدمة بشكل متكررة",
    "topTen": "كلمة السر هذه مستخدمة بكثرة",
    "userInputs": "يجب ألا يكون هناك أي بيانات شخصية أو بيانات ذات صلة بالصفحة.",
    "wordByItself": "من السهل تخميل الكلمات المنفردة"
   }
  }
 },
 "userButton": {
  "action__addAccount": "إضافة حساب",
  "action__closeUserMenu": "إغلاق قائمة المستخدم",
  "action__manageAccount": "إدارة الحساب",
  "action__openUserMenu": "فتح قائمة المستخدم",
  "action__signOut": "تسجيل الخروج",
  "action__signOutAll": "تسجيل الخروج من جميع الحسابات",
  "label__accountActions": "إجراءات الحساب",
  "label__activeSessions": "الجلسات النشطة",
  "label__userButtonPopover": "لوحة الحساب"
 },
 "userProfile": {
  "apiKeysPage": {
   "title": "مفاتيح API"
  },
  "backupCodePage": {
   "actionLabel__copied": "تم النسخ",
   "actionLabel__copy": "نسخ الكل",
   "actionLabel__download": "تحميل ملف .txt",
   "actionLabel__print": "طباعة",
   "infoText1": "سيتم تفعيل رموز النسخ الأحتياطي لهذا الحساب",
   "infoText2": "قم بتخزين الرموز في مكان آمن وحافظ على سريتها. يمكنك تجديد الرموز الأحتياطية اذا كنت تشك أن حسابك معرض للخطر",
   "subtitle__codelist": "قم بتخزين الرموز في مكان آمن وابقيها سرا.",
   "successMessage": "رموز النسخ الأحتياطي مفعلة الآن. يمكنك أستعمال واحدة من هذه الرموز لتسجيل الدخول إلى حسابك, اذا فقدت الوصول إلى جهاز المصادقة الخاص بك. كل رمز يمكن أستعماله لمرة واحدة فقط.",
   "successSubtitle": "يمكنك أستعمال واحدة من هذه الرموز لتسجيل الدخول إلى حسابك, اذا فقدت الوصول إلى جهاز المصادقة الخاص بك",
   "title": "إضافة التحقق عن طريق الرموز الأحتياطية",
   "title__codelist": "رموز النسخ الأحتياطي"
  },
  "billingPage": {
   "accountCreditsSection": {
    "title": "رصيد الحساب",
    "viewHistory": "عرض سجل الرصيد"
   },
   "creditHistoryPage": {
    "tableHeader__amount": "المبلغ",
    "tableHeader__date": "التاريخ",
    "title": "سجل رصيد الحساب"
   },
   "paymentHistorySection": {
    "empty": "لا يوجد سجل مدفوعات",
    "notFound": "لم يُعثر على محاولة الدفع",
    "tableHeader__amount": "المبلغ",
    "tableHeader__date": "التاريخ",
    "tableHeader__status": "الحالة"
   },
   "paymentMethodsSection": {
    "actionLabel__default": "تعيين كافتراضي",
    "actionLabel__remove": "إزالة",
    "add": "إضافة طريقة دفع جديدة",
    "addSubtitle": "أضف طريقة دفع جديدة إلى حسابك.",
    "cancelButton": "إلغاء",
    "formButtonPrimary__add": "إضافة طريقة دفع",
    "formButtonPrimary__pay": "ادفع {{amount}}",
    "payWithTestCardButton": "الدفع ببطاقة اختبار",
    "removeMethod": {
     "messageLine1": "سيتم إزالة {{identifier}} من هذا الحساب.",
     "messageLine2": "لن تتمكن من استخدام مصدر الدفع هذا بعد الآن، وستتوقف الاشتراكات المتكررة المرتبطة به عن العمل.",
     "successMessage": "تمت إزالة {{paymentMethod}} من حسابك.",
     "title": "إزالة طريقة الدفع"
    },
    "title": "طرق الدفع"
   },
   "start": {
    "headerTitle__payments": "المدفوعات",
    "headerTitle__plans": "الخطط",
    "headerTitle__statements": "كشوف الحساب",
    "headerTitle__subscriptions": "الاشتراك"
   },
   "statementsSection": {
    "empty": "لا توجد كشوف لعرضها",
    "itemCaption__paidForPlan": "دفع ثمن خطة {{plan}} لفترة {{period}}",
    "itemCaption__payerCredit": "رصيد من رصيد الحساب",
    "itemCaption__proratedCredit": "رصيد نسبي عن الاستخدام الجزئي للاشتراك السابق",
    "itemCaption__subscribedAndPaidForPlan": "اشتراك في خطة {{plan}} لفترة {{period}} ودفع ثمنها",
    "notFound": "لم يُعثر على الكشف",
    "tableHeader__amount": "المبلغ",
    "tableHeader__date": "التاريخ",
    "title": "كشوف الحساب",
    "totalPaid": "إجمالي المدفوع"
   },
   "subscriptionsListSection": {
    "actionLabel__manageSubscription": "إدارة",
    "actionLabel__newSubscription": "الاشتراك في خطة",
    "actionLabel__switchPlan": "تغيير الخطط",
    "overview": "نظرة عامة",
    "tableHeader__edit": "تعديل",
    "tableHeader__plan": "الخطة",
    "tableHeader__startDate": "تاريخ البدء",
    "title": "الاشتراك"
   },
   "subscriptionsSection": {
    "actionLabel__default": "إدارة"
   },
   "switchPlansSection": {
    "title": "تغيير الخطة"
   },
   "title": "الفوترة"
  },
  "connectedAccountPage": {
   "formHint": "أختر موفر خدمة لتوصيل حسابك",
   "formHint__noAccounts": "لا يوجد موفرين خدمة لتوصيل حسابك",
   "removeResource": {
    "messageLine1": "سيتم حذف هذا الموفر من حسابك {{identifier}}",
    "messageLine2": "لن تتمكن بعد الآن من استخدام هذا الحساب المتصل ولن تعمل أي ميزات تابعة.",
    "successMessage": "تم حذف هذا العنوان من حسابك {{connectedAccount}}",
    "title": "حذف الحساب المتصل"
   },
   "socialButtonsBlockButton": "إضافة الموفر {{provider|titleize}} لحسابك",
   "successMessage": "تمت إضافة موفر الخدمة الى حسابك",
   "title": "أضف حساب متصل"
  },
  "deletePage": {
   "actionDescription": "أكتب حذف حساب بالأسفل للمتابعة",
   "confirm": "حذف حساب",
   "messageLine1": "هل أنت متأكد من رغبتك في حذف حسابك؟ قد يتم الاحتفاظ ببعض البيانات المرتبطة. لطلب حذف البيانات بالكامل، يرجى الاتصال بالدعم.",
   "messageLine2": "هذا القرار نهائي ولا يمكن التراجع عنه.",
   "title": "حذف الحساب"
  },
  "emailAddressPage": {
   "emailCode": {
    "formHint": "سيتم إرسال بريد إلكتروني يحتوي على رمز التحقق لهذا البريد الإلكتروني",
    "formSubtitle": "أرسل رمز التحقق المرسل إلى {{identifier}}",
    "formTitle": "رمز التحقق",
    "resendButton": "لم يصلك الرمز؟ حاول مرة أخرى",
    "successMessage": "البريد الإلكتروني {{identifier}} تمت إضافته إلى حسابك"
   },
   "emailLink": {
    "formHint": "سيتم إرسال بريد إلكتروني يحتوي على رمز التحقق لهذا البريد الإلكتروني",
    "formSubtitle": "أنقر على رابط التحقق المرسل إلى البريد الألكتروني {{identifier}}",
    "formTitle": "رابط التحقق",
    "resendButton": "لم يصلك الرابط؟ حاول مرة أخرى",
    "successMessage": "البريد الإلكتروني {{identifier}} تمت إضافته إلى حسابك"
   },
   "enterpriseSSOLink": {
    "formButton": "انقر لتسجيل الدخول",
    "formSubtitle": "أكمل تسجيل الدخول باستخدام {{identifier}}"
   },
   "formHint": "ستحتاج إلى التحقق من هذا البريد الإلكتروني قبل إضافته إلى حسابك.",
   "removeResource": {
    "messageLine1": "سيتم حذف هذا الإيميل من حسابك {{identifier}}",
    "messageLine2": "لن تتمكن من تسجيل الدخول باستخدام عنوان البريد الإلكتروني هذا.",
    "successMessage": "تم حذف هذا العنوان من حسابك {{emailAddress}}",
    "title": "حذف عنوان البريد الإلكتروني هذا"
   },
   "title": "أضافة البريد الإلكتروني",
   "verifyTitle": "التحقق من البريد الإلكتروني"
  },
  "formButtonPrimary__add": "إضافة",
  "formButtonPrimary__continue": "متابعة",
  "formButtonPrimary__finish": "انهاء",
  "formButtonPrimary__remove": "إزالة",
  "formButtonPrimary__save": "حفظ",
  "formButtonReset": "الغاء",
  "mfaPage": {
   "formHint": "أختر طريقة للأضافة",
   "title": "أضافة التحقق بخطوتين"
  },
  "mfaPhoneCodePage": {
   "backButton": "إستخدم الرقم الموجود",
   "primaryButton__addPhoneNumber": "إضافة رقم جوال",
   "removeResource": {
    "messageLine1": "لن يتم إستلام اي رموز تحقق على {{identifier}} عند تسجيل الدخول",
    "messageLine2": "قد لا يكون حسابك آمنا. هل أنك متأكد أنك تريد المتابعة؟",
    "successMessage": "تم إلغاء التحقق بخطوتين عن طريق الرسائل النصية لرقم الجوال هذا {{mfaPhoneCode}}",
    "title": "إزالة التحقق بخطوتين"
   },
   "subtitle__availablePhoneNumbers": "أختر رقم جوال لأضافة التحقق بخطوتين عن طريق الرسائل النصية",
   "subtitle__unavailablePhoneNumbers": "لا يوجد رقم جوال لأضافة التحقق بخطوتين عن طريق الرسائل النصية",
   "successMessage1": "عند تسجيل الدخول، سوف تحتاج إلى إدخال رمز التحقق الذي تم إرساله إلى رقم الهاتف هذا كخطوة إضافية.",
   "successMessage2": "احفظ هذه الرموز الاحتياطية وقم بتخزينها في مكان آمن.\" إذا فقدت إمكانية الوصول إلى جهاز المصادقة الخاص بك، فيمكنك استخدام الرموز الاحتياطية لتسجيل الدخول.",
   "successTitle": "تم تمكين التحقق من رمز الرسائل القصيرة",
   "title": "أضافة التحقق عن طريق رمز الرسائل النصية"
  },
  "mfaTOTPPage": {
   "authenticatorApp": {
    "buttonAbleToScan__nonPrimary": "مسح رمز الQR بدلا من ذلك",
    "buttonUnableToScan__nonPrimary": "لا يمكنك مسح رمز الQR?",
    "infoText__ableToScan": "قم بإعداد طريقة تسجيل دخول جديدة في تطبيق المصادقة و قم بمسح كود الQR لربطه بحسابك",
    "infoText__unableToScan": "قم بإعداد تسجيل دخول جديدة في تطبيق المصادقة وأدخل الرمز المقدم أدناه",
    "inputLabel__unableToScan1": "تأكد من تفعيل كلمات المرور المستندة إلى الوقت أو الأستعمال الواحد, ثم أكمل ربط حسابك",
    "inputLabel__unableToScan2": "بدلا من ذلك, إذا كان المصدق الخاص بك يدعم روابط المدعومة من طرق المستندة إلى الوقت أو الأستعمال الواحد, يمكنك نسخ الرابط كله"
   },
   "removeResource": {
    "messageLine1": "رموز التحقق من برنامج المصادقة هذا ستكون غير ضروية عند تسجيل الدخول",
    "messageLine2": "قد لا يكون حسابك آمنا. هل أنك متأكد أنك تريد المتابعة؟",
    "successMessage": "تم أزالة طريقة التحقق بخطوتين من تطبيق المصادقة",
    "title": "إزالة التحقق بخطوتين"
   },
   "successMessage": "تم تمكين التحقق بخطوتين اللآن. عند تسجيل الدخول سوف يطلب منك أدخال رمز التحقق من تطبيق المصادقة الخاص بك",
   "title": "إضافة تطبيق مصادقة",
   "verifySubtitle": "أدخل رمز التحقق المنشئ في تطبيق المصادقة",
   "verifyTitle": "رمز التحقق"
  },
  "mobileButton__menu": "القائمة",
  "navbar": {
   "account": "الملف الشخصي",
   "apiKeys": "مفاتيح API",
   "billing": "الفوترة",
   "description": "إدارة معلومات ملفك الشخصي.",
   "security": "حماية",
   "title": "الملف الشخصي"
  },
  "passkeyScreen": {
   "removeResource": {
    "messageLine1": "{{name}} سوف يتم حذفه من هذا الحساب.",
    "title": "إزالة مفتاح المرور"
   },
   "subtitle__rename": "يمكنك تغيير اسم مفتاح المرور لتسهيل العثور عليه",
   "title__rename": "إعادة تسمية مفتاح المرور"
  },
  "passwordPage": {
   "checkboxInfoText__signOutOfOtherSessions": "يوصى بتسجيل الخروج من جميع الأجهزة الأخرى التي ربما قد استخدمت كلمة المرور القديمة الخاصة بك.",
   "readonly": "لا يمكن تعديل كلمة المرور لأنه لا يمكنك تسجيل الدخول إلى عن طريق حساب المؤسسة",
   "successMessage__set": "تم تعيين كلمة السر.",
   "successMessage__signOutOfOtherSessions": "تم تسجيل الخروج من جميع الأجهزة.",
   "successMessage__update": "تم تحديث كلمة السر",
   "title__set": "تعيين كلمة المرور",
   "title__update": "تغيير كلمة المرور"
  },
  "phoneNumberPage": {
   "infoText": "سيتم إرسال رسالة نصية تحتوي على رابط التحقق إلى رقم الهاتف هذا.",
   "removeResource": {
    "messageLine1": "سيتم حذف هذا الإيميل من حسابك {{identifier}}",
    "messageLine2": "لن تتمكن من تسجيل الدخول بإستخدام رقم الجوال هذا",
    "successMessage": "تم حذف هذا العنوان من حسابك {{phoneNumber}}",
    "title": "حذف رقم الجوال"
   },
   "successMessage": "تم إضافة رقم الجوال هذا {{identifier}}",
   "title": "إضافة رقم جوال",
   "verifySubtitle": "أدخل رمز التحقق المرسل إلى {{identifier}}",
   "verifyTitle": "التحقق من رقم الهاتف"
  },
  "plansPage": {
   "title": "الخطط"
  },
  "profilePage": {
   "fileDropAreaHint": "أرفع صورة بصيغة JPG, PNG, GIF أو WEBP أقل من 10 ميغابايت",
   "imageFormDestructiveActionSubtitle": "حذف صورة الملف الشخصي",
   "imageFormSubtitle": "رفع صورة للملف الشخصي",
   "imageFormTitle": "صورة الملف الشخصي",
   "readonly": "تم توفير معلومات حسابك عن طريق حساب المؤسسة ولا يمكن تعديلها",
   "successMessage": "معلومات حسابك الشخصي تم تحديثها",
   "title": "تحديث الملف الشخصي"
  },
  "start": {
   "activeDevicesSection": {
    "destructiveAction": "قم بتسجيل الخروج من الجهاز",
    "title": "الأجهزة النشطة"
   },
   "connectedAccountsSection": {
    "actionLabel__connectionFailed": "حاول مرة أخرى",
    "actionLabel__reauthorize": "أعطى الصلاحية الآن",
    "destructiveActionTitle": "حذف",
    "primaryButton": "ربط حساب",
    "subtitle__disconnected": "تم قطع الاتصال بهذا الحساب.",
    "subtitle__reauthorize": "تم تحديث النطاقات المطلوبة. هذا التحديث قد يحد من العمليات الوظيفية. يرجى إعادة ترخيص هذا التطبيق لتجنب أي مشاكل",
    "title": "الحسابات المتصلة"
   },
   "dangerSection": {
    "deleteAccountButton": "حذف الحساب",
    "title": "خطر"
   },
   "emailAddressesSection": {
    "destructiveAction": "أحذف البريد الإلكتروني",
    "detailsAction__nonPrimary": "تعيين كبريد رئيسي",
    "detailsAction__primary": "التحقق الكامل",
    "detailsAction__unverified": "تحقق من البريد الإلكتروني",
    "primaryButton": "أضافة عنوان إلكتروني",
    "title": "العنوان الإلكتروني"
   },
   "enterpriseAccountsSection": {
    "primaryButton": "ربط حساب",
    "title": "حساب المؤسسات"
   },
   "headerTitle__account": "الحساب",
   "headerTitle__security": "الأمان",
   "mfaSection": {
    "backupCodes": {
     "actionLabel__regenerate": "تجديد رموز النسخ الاحتياطي",
     "headerTitle": "رموز النسخ الاحتياطي",
     "subtitle__regenerate": "احصل على مجموعة جديدة من رموز النسخ الاحتياطي الآمنة. سيتم حذف رموز النسخ الاحتياطي السابقة ولا يمكن استخدامها.",
     "title__regenerate": "تجديد رموز النسخ الاحتياطي"
    },
    "phoneCode": {
     "actionLabel__setDefault": "تعيين كأفتراضي",
     "destructiveActionLabel": "حذف رقم الجوال"
    },
    "primaryButton": "إضافةالتحقق بخطوتين",
    "title": "التحقق بخطوتين",
    "totp": {
     "destructiveActionTitle": "حذف",
     "headerTitle": "تطبيق المصادقة"
    }
   },
   "passkeysSection": {
    "menuAction__destructive": "إزالة",
    "menuAction__rename": "إعادة تسمية",
    "primaryButton": "إضافة مفتاح مرور",
    "title": "مفاتيح المرور"
   },
   "passwordSection": {
    "primaryButton__setPassword": "تعيين كلمة المرور",
    "primaryButton__updatePassword": "تغيير كلمة المرور",
    "title": "كلمة المرور"
   },
   "phoneNumbersSection": {
    "destructiveAction": "حذف رقم الجوال",
    "detailsAction__nonPrimary": "تعيين كرئيسي",
    "detailsAction__primary": "التحقق الكامل",
    "detailsAction__unverified": "تحقق من رقم الجوال",
    "primaryButton": "إضافة رقم جوال",
    "title": "رقم الجوال"
   },
   "profileSection": {
    "primaryButton": "تحديث الملف الشخصي",
    "title": "الملف الشخصي"
   },
   "usernameSection": {
    "primaryButton__setUsername": "تعيين اسم المستخدم",
    "primaryButton__updateUsername": "تغيير اسم المستخدم",
    "title": "اسم المستخدم"
   },
   "web3WalletsSection": {
    "destructiveAction": "حذف المحفظة",
    "detailsAction__nonPrimary": "تعيين كأساسي",
    "primaryButton": "محافظ Web3",
    "title": "محافظ Web3",
    "web3SelectSolanaWalletScreen": {
     "subtitle": "حدد محفظة Solana للاتصال بحسابك.",
     "title": "إضافة محفظة Solana"
    }
   }
  },
  "usernamePage": {
   "successMessage": "تم تحديث اسم المستخدم",
   "title__set": "تحديث اسم المستخدم",
   "title__update": "تحديث اسم المستخدم"
  },
  "web3WalletPage": {
   "removeResource": {
    "messageLine1": "سيتم حذف هذه المحفظة من حسابك{{identifier}}",
    "messageLine2": "لن تتمكن من تسجيل الدخول إلى الحساب بإستخدام محفظة web3 هذه",
    "successMessage": "تم حذف هذه المحفظة من حسابك{{web3Wallet}}",
    "title": "حذف محفظة web3"
   },
   "subtitle__availableWallets": "أختر محفظة web3 لتوصيلها بحسابك",
   "subtitle__unavailableWallets": "لا توجد اي محفظة web3 متاحة",
   "successMessage": "تمت إضافة المحفظة الى حسابك.",
   "title": "إضافة محفظة web3",
   "web3WalletButtonsBlockButton": "{{provider|titleize}}"
  }
 },
 "web3SolanaWalletButtons": {
  "connect": "الاتصال باستخدام {{walletName}}",
  "continue": "المتابعة باستخدام {{walletName}}",
  "noneAvailable": "لم يتم اكتشاف محافظ Solana Web3. يرجى تثبيت {{ solanaWalletsLink || link(\"wallet extension\") }} مدعوم بـ Web3."
 }
};

export const clerk: LocalizationResource = account;
