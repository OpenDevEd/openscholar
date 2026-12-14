import type { LocalizationResource } from "@clerk/nextjs/types";

export { default as messages } from "@/messages/ja.json";

const account = {
 "locale": "ja-JP",
 "actionBlocked": {
  "subtitle": "セキュリティ上の理由により、このリクエストは完了できませんでした。",
  "title": "このリクエストを完了できませんでした",
  "traceIdLabel": "参照番号"
 },
 "backButton": "戻る",
 "badge__activePlan": "有効",
 "badge__banned": "利用停止",
 "badge__canceledEndsAt": "キャンセル済み, {{ date | shortDate('ja-JP') }}に終了",
 "badge__currentPlan": "現在のプラン",
 "badge__default": "デフォルト",
 "badge__deprovisioned": "アクセス権削除済み",
 "badge__endsAt": "{{ date | shortDate('ja-JP') }}に終了",
 "badge__expired": "期限切れ",
 "badge__freeTrial": "無料トライアル",
 "badge__otherImpersonatorDevice": "別の代理ログイン中のデバイス",
 "badge__pastDueAt": "{{ date | shortDate('ja-JP') }}に支払い期限切れ",
 "badge__pastDuePlan": "支払い遅延",
 "badge__primary": "プライマリ",
 "badge__renewsAt": "{{ date | shortDate('ja-JP') }}に更新",
 "badge__requiresAction": "アクションが必要",
 "badge__startsAt": "{{ date | shortDate('ja-JP') }}に開始",
 "badge__thisDevice": "このデバイス",
 "badge__trialEndsAt": "トライアルは {{ date | shortDate('ja-JP') }} に終了",
 "badge__unverified": "未確認",
 "badge__upcomingPlan": "今後のプラン",
 "badge__userDevice": "ユーザーデバイス",
 "badge__you": "あなた",
 "createOrganization": {
  "formButtonSubmit": "組織を作成する",
  "invitePage": {
   "formButtonReset": "スキップ"
  },
  "title": "組織の作成"
 },
 "dates": {
  "lastDay": "昨日の{{ date | timeString('ja-JP') }}に",
  "next6Days": "{{ date | weekday('ja-JP','long') }}の{{ date | timeString('ja-JP') }}に",
  "nextDay": "明日の{{ date | timeString('ja-JP') }}に",
  "numeric": "{{ date | numeric('ja-JP') }}に",
  "previous6Days": "{{ date | weekday('ja-JP','long') }}の{{ date | timeString('ja-JP') }}に",
  "sameDay": "今日の{{ date | timeString('ja-JP') }}に"
 },
 "dividerText": "または",
 "footerActionLink__alternativePhoneCodeProvider": "代わりにSMSでコードを送信",
 "footerActionLink__useAnotherMethod": "別の方法を使用する",
 "footerPageLink__help": "ヘルプ",
 "footerPageLink__privacy": "プライバシー",
 "footerPageLink__terms": "利用規約",
 "formButtonPrimary": "続ける",
 "formButtonPrimary__verify": "確認する",
 "formFieldAction__forgotPassword": "パスワードをお忘れですか？",
 "formFieldAction__hidePassword": "パスワードを非表示にする",
 "formFieldAction__showPassword": "パスワードを表示する",
 "formFieldError__matchingPasswords": "パスワードが一致します。",
 "formFieldError__notMatchingPasswords": "パスワードが一致しません。",
 "formFieldError__verificationLinkExpired": "検証リンクの有効期限が切れています。新しいリンクをリクエストしてください。",
 "formFieldHintText__optional": "任意",
 "formFieldHintText__slug": "Slugは人間が読める一意なIDで、URLでよく使われます。",
 "formFieldInputPlaceholder__apiKeyDescription": "このキーを生成する理由を記入してください",
 "formFieldInputPlaceholder__apiKeyExpirationDate": "日付を選択",
 "formFieldInputPlaceholder__apiKeyName": "シークレットキー名を入力",
 "formFieldInputPlaceholder__backupCode": "バックアップコードを入力",
 "formFieldInputPlaceholder__confirmDeletionUserAccount": "アカウント削除",
 "formFieldInputPlaceholder__emailAddress": "メールアドレスを入力",
 "formFieldInputPlaceholder__emailAddress_username": "メールアドレスまたはユーザー名",
 "formFieldInputPlaceholder__emailAddresses": "example@email.com, example2@email.com",
 "formFieldInputPlaceholder__firstName": "名",
 "formFieldInputPlaceholder__lastName": "姓",
 "formFieldInputPlaceholder__organizationDomain": "example.com",
 "formFieldInputPlaceholder__organizationDomainEmailAddress": "you@example.com",
 "formFieldInputPlaceholder__organizationName": "組織名",
 "formFieldInputPlaceholder__organizationSlug": "my-org",
 "formFieldInputPlaceholder__password": "パスワードを入力",
 "formFieldInputPlaceholder__phoneNumber": "電話番号を入力",
 "formFieldInputPlaceholder__signUpPassword": "パスワードを作成",
 "formFieldInputPlaceholder__username": "ユーザー名を入力",
 "formFieldInput__emailAddress_format": "例: name@example.com",
 "formFieldLabel__apiKey": "APIキー",
 "formFieldLabel__apiKeyDescription": "説明",
 "formFieldLabel__apiKeyExpiration": "有効期限",
 "formFieldLabel__apiKeyName": "シークレットキー名",
 "formFieldLabel__automaticInvitations": "このドメインの自動招待を有効にする",
 "formFieldLabel__backupCode": "バックアップコード",
 "formFieldLabel__confirmDeletion": "削除の確認",
 "formFieldLabel__confirmPassword": "パスワードの確認",
 "formFieldLabel__currentPassword": "現在のパスワード",
 "formFieldLabel__emailAddress": "メールアドレス",
 "formFieldLabel__emailAddress_username": "メールアドレスまたはユーザー名",
 "formFieldLabel__emailAddresses": "メールアドレス",
 "formFieldLabel__firstName": "名",
 "formFieldLabel__lastName": "姓",
 "formFieldLabel__newPassword": "新しいパスワード",
 "formFieldLabel__organizationDomain": "ドメイン",
 "formFieldLabel__organizationDomainDeletePending": "保留中の招待と提案を削除",
 "formFieldLabel__organizationDomainEmailAddress": "確認用のメールアドレス",
 "formFieldLabel__organizationDomainEmailAddressDescription": "このドメインを確認するためのコードを受け取るメールアドレスを入力してください。",
 "formFieldLabel__organizationName": "組織名",
 "formFieldLabel__organizationSlug": "Slug",
 "formFieldLabel__passkeyName": "パスキー名",
 "formFieldLabel__password": "パスワード",
 "formFieldLabel__phoneNumber": "電話番号",
 "formFieldLabel__role": "役割",
 "formFieldLabel__signOutOfOtherSessions": "他の全てのデバイスからサインアウト",
 "formFieldLabel__username": "ユーザー名",
 "identityPreviewEditButton__emailAddress": "メールアドレスを編集",
 "identityPreviewEditButton__identifier": "識別子を編集",
 "identityPreviewEditButton__phoneNumber": "電話番号を編集",
 "lastAuthenticationStrategy": "最後に使用したもの",
 "maintenanceMode": "現在メンテナンス中です。数分程度で完了する予定ですので、そのままお待ちください。",
 "membershipRole__admin": "管理者",
 "membershipRole__basicMember": "メンバー",
 "membershipRole__guestMember": "ゲスト",
 "paginationButton__next": "次へ",
 "paginationButton__previous": "前へ",
 "paginationRowText__displaying": "表示中",
 "paginationRowText__of": "全",
 "reverification": {
  "alternativeMethods": {
   "actionLink": "ヘルプを取得",
   "actionText": "これらのいずれもお持ちでないですか？",
   "blockButton__backupCode": "バックアップコードを使用する",
   "blockButton__emailCode": "{{identifier}} にメールコードを送信",
   "blockButton__passkey": "パスキーを使用する",
   "blockButton__password": "パスワードで続行",
   "blockButton__phoneCode": "{{identifier}} にSMSコードを送信",
   "blockButton__totp": "認証アプリを使用する",
   "getHelp": {
    "blockButton__emailSupport": "メールサポート",
    "content": "アカウントの確認に問題がある場合は、メールでお問い合わせいただければ、できるだけ早くアクセスを回復できるよう対応いたします。",
    "title": "ヘルプを取得"
   },
   "subtitle": "問題が発生していますか？これらの方法のいずれかを使用して本人確認を行うことができます。",
   "title": "別の方法を使用"
  },
  "backupCodeMfa": {
   "subtitle": "二段階認証の設定時に受け取ったバックアップコードを入力してください",
   "title": "バックアップコードを入力"
  },
  "emailCode": {
   "formTitle": "検証コード",
   "resendButton": "コードが届いていませんか？再送信",
   "subtitle": "続行するには、メールに送信されたコードを入力してください",
   "title": "確認が必要です"
  },
  "noAvailableMethods": {
   "message": "確認を続行できません。利用可能な認証要素が設定されていません。",
   "subtitle": "エラーが発生しました",
   "title": "アカウントを確認できません"
  },
  "passkey": {
   "blockButton__passkey": "パスキーを使用する",
   "subtitle": "パスキーを使用すると、ご本人であることを確認できます。デバイスから指紋認証、顔認証、または画面ロックの解除を求められる場合があります。",
   "title": "パスキーを使用する"
  },
  "password": {
   "actionLink": "別の方法を使用",
   "subtitle": "続行するには現在のパスワードを入力してください",
   "title": "確認が必要です"
  },
  "phoneCode": {
   "formTitle": "検証コード",
   "resendButton": "コードが届いていませんか？再送信",
   "subtitle": "続行するには、電話に送信されたコードを入力してください",
   "title": "確認が必要です"
  },
  "phoneCodeMfa": {
   "formTitle": "検証コード",
   "resendButton": "コードが届いていませんか？再送信",
   "subtitle": "続行するには、電話に送信されたコードを入力してください",
   "title": "確認が必要です"
  },
  "totpMfa": {
   "formTitle": "検証コード",
   "subtitle": "続行するには、認証アプリで生成されたコードを入力してください",
   "title": "確認が必要です"
  }
 },
 "searchInput": {
  "action__clear": "検索をクリア"
 },
 "signIn": {
  "accountSwitcher": {
   "action__addAccount": "アカウントを追加",
   "action__signOutAll": "全てのアカウントからサインアウト",
   "subtitle": "続行するアカウントを選択してください。",
   "title": "アカウントを選択"
  },
  "alternativeMethods": {
   "actionLink": "ヘルプを取得",
   "actionText": "これらのいずれも持っていませんか？",
   "blockButton__backupCode": "バックアップコードを使用する",
   "blockButton__emailCode": "{{identifier}}にメールコードを送信",
   "blockButton__emailLink": "{{identifier}}にメールリンクを送信",
   "blockButton__passkey": "パスキーでサインインする",
   "blockButton__password": "パスワードでサインインする",
   "blockButton__phoneCode": "{{identifier}}にSMSコードを送信",
   "blockButton__totp": "認証アプリを使用する",
   "getHelp": {
    "blockButton__emailSupport": "メールサポート",
    "content": "アカウントにサインインできない場合は、メールでお問い合わせいただければ、できるだけ早くアクセスを回復するためにお手伝いいたします。",
    "title": "ヘルプを取得"
   },
   "subtitle": "問題が発生していますか？これらの方法を使用してサインインすることができます。",
   "title": "別の方法を使用"
  },
  "alternativePhoneCodeProvider": {
   "formTitle": "検証コード",
   "resendButton": "コードが届いていませんか？再送信",
   "subtitle": "Openscholar へ進む",
   "title": "{{provider}} を確認してください"
  },
  "backupCodeMfa": {
   "subtitle": "バックアップコードは、二段階認証の設定時に受け取ったものです",
   "title": "バックアップコードを入力"
  },
  "emailCode": {
   "formTitle": "検証コード",
   "resendButton": "コードを再送信",
   "subtitle": "Openscholar へ進む",
   "title": "メールを確認"
  },
  "emailCodeMfa": {
   "formTitle": "メールを確認",
   "resendButton": "コードが届いていませんか？再送信",
   "subtitle": "Openscholar へ進む",
   "title": "メールを確認"
  },
  "emailLink": {
   "clientMismatch": {
    "subtitle": "続行するには、サインインを開始したデバイスとブラウザで検証リンクを開いてください",
    "title": "このデバイスでは検証リンクが無効です"
   },
   "expired": {
    "subtitle": "元のタブに戻って続行してください。",
    "title": "この検証リンクは期限切れです"
   },
   "failed": {
    "subtitle": "元のタブに戻って続行してください。",
    "title": "この検証リンクは無効です"
   },
   "formSubtitle": "メールに送信された検証リンクを使用してください",
   "formTitle": "検証リンク",
   "loading": {
    "subtitle": "まもなくリダイレクトされます",
    "title": "サインイン中..."
   },
   "resendButton": "リンクを再送信",
   "subtitle": "Openscholar へ進む",
   "title": "メールを確認",
   "unusedTab": {
    "title": "このタブを閉じてもかまいません"
   },
   "verified": {
    "subtitle": "まもなくリダイレクトされます",
    "title": "サインインが完了しました"
   },
   "verifiedSwitchTab": {
    "subtitle": "続行するには元のタブに戻ってください",
    "subtitleNewTab": "新しく開いたタブに戻って続行してください",
    "titleNewTab": "他のタブでサインイン済み"
   },
   "verifiedTransferable": {
    "subtitle": "続行するには元のタブに戻ってください",
    "title": "メールアドレスを確認しました"
   }
  },
  "emailLinkMfa": {
   "formSubtitle": "メールに送信された確認リンクを使用してください",
   "resendButton": "リンクが届いていませんか？再送信",
   "subtitle": "Openscholar へ進む",
   "title": "メールを確認してください"
  },
  "enterpriseConnections": {
   "subtitle": "続行するエンタープライズアカウントを選択してください。",
   "title": "エンタープライズアカウントを選択"
  },
  "enterpriseSSO": {
   "formButtonPrimary": "SSOで続行"
  },
  "forgotPassword": {
   "formTitle": "パスワードリセットコード",
   "resendButton": "コードを再送信",
   "subtitle": "パスワードをリセットするために",
   "subtitle_email": "まず、メールアドレスに送信されたコードを入力してください",
   "subtitle_phone": "まず、電話に送信されたコードを入力してください",
   "title": "パスワードをリセット"
  },
  "forgotPasswordAlternativeMethods": {
   "blockButton__resetPassword": "パスワードをリセット",
   "label__alternativeMethods": "または、別の方法でサインインしてください。",
   "title": "パスワードをお忘れですか？"
  },
  "newDeviceVerificationNotice": "新しいデバイスからサインインしています。アカウントのセキュリティを保つため、確認をお願いしています。",
  "noAvailableMethods": {
   "message": "サインインできません。利用可能な認証方法がありません。",
   "subtitle": "エラーが発生しました",
   "title": "サインインできません"
  },
  "passkey": {
   "subtitle": "パスキーを使用すると、ご本人であることを確認できます。デバイスから指紋認証、顔認証、または画面ロックの解除を求められる場合があります。",
   "title": "パスキーを使用する"
  },
  "password": {
   "actionLink": "別の方法を使用",
   "subtitle": "アカウントに関連付けられたパスワードを入力してください",
   "title": "パスワードを入力"
  },
  "passwordCompromised": {
   "title": "漏洩したパスワード"
  },
  "passwordPwned": {
   "title": "漏洩したパスワード"
  },
  "passwordUntrusted": {
   "title": "信頼できないパスワード"
  },
  "phoneCode": {
   "formTitle": "検証コード",
   "resendButton": "コードを再送信",
   "subtitle": "Openscholar へ進む",
   "title": "電話を確認してください"
  },
  "phoneCodeMfa": {
   "formTitle": "検証コード",
   "resendButton": "コードを再送信",
   "subtitle": "続行するには、電話に送信された検証コードを入力してください",
   "title": "電話を確認してください"
  },
  "protectCheck": {
   "loading": "読み込み中…",
   "retryButton": "再試行",
   "subtitle": "リクエストを確認しています。しばらくお待ちください。",
   "title": "リクエストを確認しています"
  },
  "resetPassword": {
   "formButtonPrimary": "パスワードをリセット",
   "requiredMessage": "セキュリティ上の理由から、パスワードのリセットが必要です。",
   "successMessage": "パスワードが正常に変更されました。お待ちください、サインインしています。",
   "title": "パスワードをリセット"
  },
  "resetPasswordMfa": {
   "detailsLabel": "パスワードをリセットする前に、身元を確認する必要があります。"
  },
  "ssoBypass": {
   "actionLink": "SSOを使用できませんか？",
   "code": {
    "resendButton": "コードが届きませんか？再送信",
    "subtitle": "Openscholar に進むため",
    "title": "メールを確認してください"
   },
   "notice": "組織ではシングルサインオンが必須です。SSOを使わずに続行すると、その記録が残ります。"
  },
  "start": {
   "actionLink": "サインアップ",
   "actionLink__join_waitlist": "ウェイトリストに登録",
   "actionLink__use_email": "メールアドレスを使用",
   "actionLink__use_email_username": "メールアドレスまたはユーザー名を使用",
   "actionLink__use_passkey": "代わりにパスキーを使用",
   "actionLink__use_phone": "電話番号を使用",
   "actionLink__use_username": "ユーザー名を使用",
   "actionText": "アカウントをお持ちでないですか？",
   "actionText__join_waitlist": "先行体験にご興味ありますか？",
   "alternativePhoneCodeProvider": {
    "actionLink": "別の方法を使用",
    "label": "{{provider}} の電話番号",
    "subtitle": "{{provider}} で検証コードを受け取るための電話番号を入力してください。",
    "title": "{{provider}} を使って Openscholar にサインイン"
   },
   "subtitle": "検索、ライブラリ、スクリーニングにアクセスするにはサインインしてください。",
   "title": "Openscholar にサインイン",
   "titleCombined": "Openscholar へ進む",
   "subtitleCombined": "検索、ライブラリ、スクリーニングにアクセスするにはサインインしてください。"
  },
  "totpMfa": {
   "formTitle": "検証コード",
   "subtitle": "続行するには、認証アプリで生成された検証コードを入力してください",
   "title": "二段階認証"
  },
  "web3Solana": {
   "subtitle": "サインインするには下のウォレットを選択してください",
   "title": "Solana でサインイン"
  }
 },
 "signInEnterPasswordTitle": "パスワードを入力してください",
 "signUp": {
  "alternativePhoneCodeProvider": {
   "resendButton": "コードが届いていませんか？再送信",
   "subtitle": "{{provider}} に送信された確認コードを入力してください",
   "title": "{{provider}} を確認してください"
  },
  "continue": {
   "actionLink": "サインイン",
   "actionText": "アカウントをお持ちですか？",
   "subtitle": "続行するには残りの詳細を入力してください",
   "title": "未入力のフィールドを入力"
  },
  "emailCode": {
   "formSubtitle": "メールアドレスに送信された確認コードを入力してください",
   "formTitle": "確認コード",
   "resendButton": "コードを再送信",
   "subtitle": "メールに送信された確認コードを入力してください",
   "title": "メールアドレスを確認"
  },
  "emailLink": {
   "clientMismatch": {
    "subtitle": "続行するには、サインアップを開始したデバイスとブラウザで検証リンクを開いてください",
    "title": "このデバイスでは検証リンクが無効です"
   },
   "formSubtitle": "メールアドレスに送信された確認リンクを使用してください",
   "formTitle": "確認リンク",
   "loading": {
    "title": "登録中..."
   },
   "resendButton": "リンクを再送信",
   "subtitle": "Openscholar へ進む",
   "title": "メールアドレスを確認",
   "verified": {
    "title": "登録が完了しました"
   },
   "verifiedSwitchTab": {
    "subtitle": "続行するために新しく開いたタブに戻ってください",
    "subtitleNewTab": "続行するために前のタブに戻ってください",
    "title": "メールアドレスが正常に確認されました"
   }
  },
  "enterpriseConnections": {
   "subtitle": "続行するエンタープライズアカウントを選択してください。",
   "title": "エンタープライズアカウントを選択"
  },
  "legalConsent": {
   "checkbox": {
    "label__onlyPrivacyPolicy": "{{privacyPolicyLink || link(\"個人情報保護方針\")}}に同意します",
    "label__onlyTermsOfService": "{{termsOfServiceLink || link(\"利用規約\")}}に同意します",
    "label__termsOfServiceAndPrivacyPolicy": "{{termsOfServiceLink || link(\"利用規約\")}}と{{privacyPolicyLink || link(\"個人情報保護方針\")}}に同意します"
   },
   "continue": {
    "subtitle": "続行する前に、利用条件を読み同意してください",
    "title": "法的同意"
   }
  },
  "phoneCode": {
   "formSubtitle": "電話番号に送信された確認コードを入力してください",
   "formTitle": "確認コード",
   "resendButton": "コードを再送信",
   "subtitle": "電話に送信された確認コードを入力してください",
   "title": "電話番号を確認"
  },
  "protectCheck": {
   "loading": "読み込み中…",
   "retryButton": "再試行",
   "subtitle": "リクエストを確認しています。しばらくお待ちください。",
   "title": "リクエストを確認しています"
  },
  "restrictedAccess": {
   "actionLink": "サインイン",
   "actionText": "既にアカウントをお持ちですか？",
   "blockButton__emailSupport": "サポートに連絡",
   "blockButton__joinWaitlist": "待機リストに参加",
   "subtitle": "現在サインアップは無効になっています。アクセス権限があると思われる場合は、サポートまでご連絡ください。",
   "subtitleWaitlist": "現在サインアップは無効になっています。リリース時に最初に通知を受け取るには、待機リストにご参加ください。",
   "title": "アクセス制限"
  },
  "start": {
   "actionLink": "サインイン",
   "actionLink__use_email": "代わりにメールアドレスを使用",
   "actionLink__use_phone": "代わりに電話番号を使用",
   "actionText": "アカウントをお持ちですか？",
   "alternativePhoneCodeProvider": {
    "actionLink": "別の方法を使用",
    "label": "{{provider}} の電話番号",
    "subtitle": "{{provider}} で検証コードを受け取るための電話番号を入力してください。",
    "title": "{{provider}} を使って Openscholar にサインアップ"
   },
   "subtitle": "公開アルファ版の間は無料です。カードは不要です。",
   "subtitleCombined": "公開アルファ版の間は無料です。カードは不要です。",
   "title": "アカウントを作成",
   "titleCombined": "アカウントを作成"
  },
  "web3Solana": {
   "subtitle": "サインアップするには下のウォレットを選択してください",
   "title": "Solana でサインアップ"
  }
 },
 "socialButtonsBlockButton": "{{provider|titleize}}で続ける",
 "socialButtonsBlockButtonManyInView": "{{provider|titleize}}",
 "unstable__errors": {
  "action_blocked": "この操作を完了できませんでした。しばらくしてから再試行するか、問題が続く場合はサポートにお問い合わせください。",
  "already_a_member_in_organization": "{{email}} は既にこの組織のメンバーです。",
  "api_key_name_already_exists": "API キーの名前はすでに使われています。",
  "api_key_usage_exceeded": "利用上限に達しました。有料プランにアップグレードすると上限を解除できます。",
  "avatar_file_size_exceeded": "ファイルサイズが10MBの上限を超えています。より小さいファイルを選択してください。",
  "avatar_file_type_invalid": "サポートされていないファイル形式です。JPG、PNG、GIF、またはWEBP画像をアップロードしてください。",
  "captcha_invalid": "セキュリティ検証に失敗しました。もう一度お試しください。",
  "captcha_unavailable": "ボット検証に失敗したため、サインアップに失敗しました。ページを更新して再試行するか、サポートに連絡してさらに支援を受けてください。",
  "form_code_incorrect": "入力されたコードが正しくありません。",
  "form_email_address_blocked": "一時的なメールサービスはサポートされていません。アカウントを作成するには、通常のメールアドレスを使用してください。",
  "form_identifier_exists__email_address": "このメールアドレスは既に使用されています。別のものをお試しください。",
  "form_identifier_not_found": "その情報に一致するアカウントが見つかりませんでした。",
  "form_new_password_matches_current": "新しいパスワードを現在のパスワードと同じにすることはできません。",
  "form_param_format_invalid": "入力された値の形式が正しくありません。確認して修正してください。",
  "form_param_format_invalid__email_address": "メールアドレスの形式が正しくありません。",
  "form_param_nil": "この項目は必須です。空欄にはできません。",
  "form_password_incorrect": "入力されたパスワードが正しくありません。もう一度お試しください。",
  "form_password_length_too_short": "パスワードが短すぎます。8文字以上である必要があります。",
  "form_password_matches_identifier": "パスワードは、メールアドレス、電話番号、ユーザー名と同じにできません。アカウントの安全のため、別のパスワードを使用してください。",
  "form_password_not_strong_enough": "パスワードの強度が不十分です。",
  "form_password_or_identifier_incorrect": "パスワードまたはメールアドレスが正しくありません。もう一度お試しいただくか、別の方法をご利用ください。",
  "form_password_pwned": "このパスワードは侵害の一部として見つかったため使用できません。別のパスワードを試してください。",
  "form_password_pwned__sign_in": "このパスワードは侵害の一部として見つかったため使用できません。パスワードをリセットしてください。",
  "form_password_untrusted__sign_in": "このパスワードは安全でない可能性があります。アカウントを保護するため、別のサインイン方法を使用してください。サインイン後にパスワードのリセットが必要になります。",
  "form_password_validation_failed": "パスワードが間違っています",
  "form_username_invalid_length": "ユーザー名は{{min_length}}文字以上{{max_length}}文字以下である必要があります。",
  "form_username_needs_non_number_char": "ユーザー名には少なくとも1つの数字以外の文字が含まれている必要があります。",
  "identification_deletion_failed": "最後の識別情報は削除できません。",
  "insufficient_seats_change_plan": "組織に、希望する人数のメンバーを招待できるだけの席がありません。招待したい人数に対応したプランに変更してください。",
  "insufficient_seats_contact_support": "組織に、希望する人数のメンバーを招待できるだけの席がありません。サポートにお問い合わせください。",
  "not_allowed_access": "メールアドレスまたは電話番号は登録に使用できません。これは、'+', '=', '#' または '.' がメールアドレスに使用されているか、一時的な電子メールサービスに接続されたドメインが使用されているか、明示的な除外が行われているためです。エラーが発生した場合は、サポートに連絡してください。",
  "oauth_access_denied": "アカウントへのアクセスを許可しませんでした。",
  "organization_membership_quota_exceeded": "保留中の招待を含め、組織のメンバー数の上限に達しました。",
  "organization_not_found_or_unauthorized": "この組織のメンバーではなくなりました。別の組織を選択するか、新しく作成してください。",
  "organization_not_found_or_unauthorized_with_create_organization_disabled": "この組織のメンバーではなくなりました。別の組織を選択してください。",
  "passkey_already_exists": "このデバイスには既にパスキーが登録されています。",
  "passkey_not_supported": "このデバイスではパスキーはサポートされていません。",
  "passkey_pa_not_supported": "登録にはプラットフォーム認証器が必要ですが、このデバイスは対応していません。",
  "passkey_registration_cancelled": "パスキーの登録はキャンセルされたか、タイムアウトしました。",
  "passkey_retrieval_cancelled": "パスキーの確認はキャンセルされたか、タイムアウトしました。",
  "passwordComplexity": {
   "maximumLength": "{{length}}文字未満",
   "minimumLength": "{{length}}文字以上",
   "requireLowercase": "小文字を含む",
   "requireNumbers": "数字を含む",
   "requireSpecialCharacter": "特殊文字を含む",
   "requireUppercase": "大文字を含む",
   "sentencePrefix": "パスワードは次の条件を満たす必要があります："
  },
  "protect_check_execution_failed": "確認を完了できませんでした。もう一度お試しください。",
  "protect_check_invalid_script": "確認を読み込めませんでした。問題が続く場合はサポートにお問い合わせください。",
  "protect_check_invalid_sdk_url": "確認を開始できませんでした。サポートにお問い合わせください。",
  "protect_check_required": "このサインインには、ここでは表示できない追加の確認手順が必要です。もう一度お試しいただくか、別のサインイン方法をご利用ください。",
  "protect_check_script_load_failed": "確認を読み込めませんでした。ネットワークの問題、または確認スクリプトをブロックする Content Security Policy が原因の可能性があります。もう一度お試しいただくか、サポートにお問い合わせください。",
  "protect_check_timed_out": "時間内に確認を完了できませんでした。もう一度お試しください。",
  "protect_check_unsupported_environment": "この環境では確認を利用できません。標準のブラウザで続行するか、サポートにお問い合わせください。",
  "session_exists": "既にサインインしています。",
  "sso_bypass_domain_not_served": "このメンバーのメールアドレスはどの接続でも扱われていないため、追加できませんでした。",
  "ticket_expired_code": "このリンクの有効期限が切れています。最初からやり直すか、新しいリンクをリクエストしてください。",
  "ticket_invalid_code": "このリンクは無効であるか、すでに使用されています。最初からやり直すか、新しいリンクをリクエストしてください。",
  "too_many_requests": "リクエストが多すぎます。しばらくしてからもう一度お試しください。",
  "too_many_unverified_identifications": "このアカウントには確認待ちの項目が多すぎます。不要な未確認のメールアドレス、電話番号、ウォレットを削除するか、未完了のパスキー設定が期限切れになるまで数分待ってから、もう一度お試しください。",
  "verification_expired": "この確認は期限切れです。もう一度お試しください。",
  "verification_failed": "失敗した試行が多すぎます。同じ方法または別の方法でもう一度お試しください。",
  "web3_missing_identifier": "Web3ウォレット拡張機能が見つかりません。続行するにはインストールしてください。",
  "web3_signature_request_rejected": "署名リクエストを拒否しました。続行するにはもう一度お試しください。",
  "web3_solana_signature_generation_failed": "署名の生成中にエラーが発生しました。続行するにはもう一度お試しください。",
  "zxcvbn": {
   "couldBeStronger": "パスワードは有効ですが、もう少し強化できます。文字を追加してみてください。",
   "goodPassword": "パスワードは全ての要件を満たしています。",
   "notEnough": "パスワードの強度が十分ではありません。",
   "suggestions": {
    "allUppercase": "全ての文字を大文字にするのではなく、一部の文字を大文字にしてください。",
    "anotherWord": "より一般的でない単語を追加してください。",
    "associatedYears": "自分に関連する年号は避けてください。",
    "capitalization": "最初の文字以外も大文字にしてください。",
    "dates": "自分に関連する日付や年号は避けてください。",
    "l33t": "予測可能な文字の代替（例：'@' で 'a' を置き換える）を避けてください。",
    "longerKeyboardPattern": "長いキーボードパターンを使用し、タイピングの方向を複数回変えてください。",
    "noNeed": "シンボル、数字、大文字の使用なしでも強力なパスワードを作成できます。",
    "pwned": "他の場所でこのパスワードを使用している場合は、変更する必要があります。",
    "recentYears": "最近の年号は避けてください。",
    "repeated": "繰り返される単語や文字を避けてください。",
    "reverseWords": "一般的な単語の逆さ読みは避けてください。",
    "sequences": "一般的な文字の並びを避けてください。",
    "useWords": "複数の単語を使用してくださいが、一般的なフレーズは避けてください。"
   },
   "warnings": {
    "common": "これは一般的に使われるパスワードです。",
    "commonNames": "一般的な名前や姓は推測しやすいです。",
    "dates": "日付は推測しやすいです。",
    "extendedRepeat": "\"abcabcabc\" といった繰り返しパターンは推測しやすいです。",
    "keyPattern": "短いキーボードパターンは推測しやすいです。",
    "namesByThemselves": "単体の名前や姓は推測しやすいです。",
    "pwned": "このパスワードはインターネット上のデータ侵害によって公開されています。",
    "recentYears": "最近の年号は推測しやすいです。",
    "sequences": "\"abc\" といった一般的な文字の並びは推測しやすいです。",
    "similarToCommon": "これは一般的に使われるパスワードに類似しています。",
    "simpleRepeat": "\"aaa\" といった繰り返し文字は推測しやすいです。",
    "straightRow": "キーボード上の連続した行は推測しやすいです。",
    "topHundred": "これは頻繁に使われるパスワードです。",
    "topTen": "これはよく使われるパスワードです。",
    "userInputs": "個人情報やページに関連するデータは含まれていないはずです。",
    "wordByItself": "単語単体では推測しやすいです。"
   }
  }
 },
 "userButton": {
  "action__addAccount": "アカウントの追加",
  "action__closeUserMenu": "ユーザーメニューを閉じる",
  "action__manageAccount": "アカウントの管理",
  "action__openUserMenu": "ユーザーメニューを開く",
  "action__signOut": "サインアウト",
  "action__signOutAll": "全てのアカウントからサインアウト",
  "label__accountActions": "アカウント操作",
  "label__activeSessions": "アクティブセッション",
  "label__userButtonPopover": "アカウントパネル"
 },
 "userProfile": {
  "apiKeysPage": {
   "title": "APIキー"
  },
  "backupCodePage": {
   "actionLabel__copied": "コピー済み！",
   "actionLabel__copy": "全てコピー",
   "actionLabel__download": ".txtでダウンロード",
   "actionLabel__print": "印刷",
   "infoText1": "このアカウントではバックアップコードが有効になります。",
   "infoText2": "バックアップコードは秘密に保管し、安全に保存してください。疑わしい場合はバックアップコードを再生成することができます。",
   "subtitle__codelist": "バックアップコードを安全に保管し、秘密にしてください。",
   "successMessage": "バックアップコードが有効になりました。認証デバイスにアクセスできない場合、これらのいずれかを使用してアカウントにサインインできます。各コードは一度しか使用できません。",
   "successSubtitle": "認証デバイスにアクセスできない場合、これらのいずれかを使用してアカウントにサインインできます。",
   "title": "バックアップコードの追加",
   "title__codelist": "バックアップコード"
  },
  "billingPage": {
   "accountCreditsSection": {
    "title": "アカウントクレジット",
    "viewHistory": "クレジット履歴を表示"
   },
   "creditHistoryPage": {
    "tableHeader__amount": "金額",
    "tableHeader__date": "日付",
    "title": "アカウントクレジット履歴"
   },
   "paymentHistorySection": {
    "empty": "支払い履歴はありません",
    "notFound": "該当する支払いが見つかりません",
    "tableHeader__amount": "金額",
    "tableHeader__date": "日付",
    "tableHeader__status": "ステータス"
   },
   "paymentMethodsSection": {
    "actionLabel__default": "デフォルトに設定",
    "actionLabel__remove": "削除",
    "add": "新しい支払い方法を追加",
    "addSubtitle": "アカウントに新しい支払い方法を追加します。",
    "cancelButton": "キャンセル",
    "formButtonPrimary__add": "支払い方法を追加",
    "formButtonPrimary__pay": "{{amount}}を支払う",
    "payWithTestCardButton": "テストカードで支払う",
    "removeMethod": {
     "messageLine1": "{{identifier}} はこのアカウントから削除されます。",
     "messageLine2": "この支払い元は使用できなくなり、この支払い元に依存する定期サブスクリプションも動作しなくなります。",
     "successMessage": "{{paymentMethod}} はアカウントから削除されました。",
     "title": "支払い方法の削除"
    },
    "title": "支払い方法"
   },
   "start": {
    "headerTitle__payments": "支払い",
    "headerTitle__plans": "プラン",
    "headerTitle__statements": "明細",
    "headerTitle__subscriptions": "サブスクリプション"
   },
   "statementsSection": {
    "empty": "表示する明細はありません",
    "itemCaption__paidForPlan": "{{plan}} {{period}} プランの支払い",
    "itemCaption__payerCredit": "アカウント残高からのクレジット",
    "itemCaption__proratedCredit": "前のサブスクリプションの未使用分に対する按分クレジット",
    "itemCaption__subscribedAndPaidForPlan": "{{plan}} {{period}} プランの契約と支払いが完了しました",
    "notFound": "明細が見つかりません",
    "tableHeader__amount": "金額",
    "tableHeader__date": "日付",
    "title": "明細",
    "totalPaid": "支払い合計"
   },
   "subscriptionsListSection": {
    "actionLabel__manageSubscription": "管理",
    "actionLabel__newSubscription": "プランに申し込む",
    "actionLabel__switchPlan": "プランを切り替える",
    "overview": "概要",
    "tableHeader__edit": "編集",
    "tableHeader__plan": "プラン",
    "tableHeader__startDate": "開始日",
    "title": "サブスクリプション"
   },
   "subscriptionsSection": {
    "actionLabel__default": "管理"
   },
   "switchPlansSection": {
    "title": "プランを切り替える"
   },
   "title": "請求"
  },
  "connectedAccountPage": {
   "formHint": "アカウントを連携するプロバイダを選択してください。",
   "formHint__noAccounts": "利用可能な外部アカウントプロバイダはありません。",
   "removeResource": {
    "messageLine1": "{{identifier}}はこのアカウントから削除されます。",
    "messageLine2": "この連携アカウントを使用することはできなくなり、関連する機能も使用できなくなります。",
    "successMessage": "{{connectedAccount}}がアカウントから削除されました。",
    "title": "連携アカウントの削除"
   },
   "socialButtonsBlockButton": "{{provider|titleize}}",
   "successMessage": "プロバイダがアカウントに追加されました",
   "title": "連携アカウントの追加"
  },
  "deletePage": {
   "actionDescription": "続行するには下記に \"アカウント削除\" と入力してください。",
   "confirm": "アカウント削除",
   "messageLine1": "アカウントを削除してもよろしいですか？一部の関連データが保持される場合があります。完全なデータ削除をリクエストするには、サポートにお問い合わせください。",
   "messageLine2": "この操作は永久的で取り消すことはできません。",
   "title": "アカウントの削除"
  },
  "emailAddressPage": {
   "emailCode": {
    "formHint": "このメールアドレスには検証コードが含まれたメールが送信されます。",
    "formSubtitle": "{{identifier}}に送信された検証コードを入力してください。",
    "formTitle": "検証コード",
    "resendButton": "コードを再送信",
    "successMessage": "メールアドレス{{identifier}}がアカウントに追加されました。"
   },
   "emailLink": {
    "formHint": "このメールアドレスには検証リンクが含まれたメールが送信されます。",
    "formSubtitle": "{{identifier}}に送信されたメールの検証リンクをクリックしてください。",
    "formTitle": "検証リンク",
    "resendButton": "リンクを再送信",
    "successMessage": "メールアドレス{{identifier}}がアカウントに追加されました。"
   },
   "enterpriseSSOLink": {
    "formButton": "クリックしてサインイン",
    "formSubtitle": "{{identifier}} でサインインを完了してください"
   },
   "formHint": "このメールアドレスをアカウントに追加する前に、確認する必要があります。",
   "removeResource": {
    "messageLine1": "{{identifier}}はこのアカウントから削除されます。",
    "messageLine2": "このメールアドレスを使用してのサインインはできなくなります。",
    "successMessage": "{{emailAddress}}がアカウントから削除されました。",
    "title": "メールアドレスの削除"
   },
   "title": "メールアドレスの追加",
   "verifyTitle": "メールアドレスの確認"
  },
  "formButtonPrimary__add": "追加",
  "formButtonPrimary__continue": "続行",
  "formButtonPrimary__finish": "完了",
  "formButtonPrimary__remove": "削除",
  "formButtonPrimary__save": "保存",
  "formButtonReset": "キャンセル",
  "mfaPage": {
   "formHint": "追加する方法を選択してください。",
   "title": "二段階認証の追加"
  },
  "mfaPhoneCodePage": {
   "backButton": "既存の番号を使用",
   "primaryButton__addPhoneNumber": "電話番号を追加",
   "removeResource": {
    "messageLine1": "{{identifier}}はサインイン時に認証コードを受け取らなくなります。",
    "messageLine2": "アカウントのセキュリティが低下する可能性があります。本当に削除しますか？",
    "successMessage": "{{mfaPhoneCode}}のSMSコード二段階認証が削除されました。",
    "title": "二段階認証の削除"
   },
   "subtitle__availablePhoneNumbers": "SMSコード二段階認証のために登録する電話番号を選択してください。",
   "subtitle__unavailablePhoneNumbers": "SMSコード二段階認証のために利用可能な電話番号はありません。",
   "successMessage1": "サインイン時には、追加のステップとしてこの電話番号に送信された検証コードを入力する必要があります。",
   "successMessage2": "これらのバックアップコードを保存し、安全な場所に保管してください。認証デバイスへのアクセスを失った場合、バックアップコードを使用してサインインできます。",
   "successTitle": "SMSコード認証が有効になりました",
   "title": "SMSコード認証の追加"
  },
  "mfaTOTPPage": {
   "authenticatorApp": {
    "buttonAbleToScan__nonPrimary": "代わりにQRコードをスキャンする",
    "buttonUnableToScan__nonPrimary": "QRコードをスキャンできませんか？",
    "infoText__ableToScan": "認証アプリで新しいサインイン方法を設定し、以下のQRコードをスキャンしてアカウントとリンクさせます。",
    "infoText__unableToScan": "認証アプリで新しいサインイン方法を設定し、以下のキーを入力してください。",
    "inputLabel__unableToScan1": "タイムベースまたはワンタイムパスワードが有効になっていることを確認し、アカウントのリンクを完了してください。",
    "inputLabel__unableToScan2": "また、認証アプリがTOTP URIをサポートしている場合は、完全なURIをコピーすることもできます。"
   },
   "removeResource": {
    "messageLine1": "この認証アプリからの検証コードは、サインイン時には不要になります。",
    "messageLine2": "アカウントのセキュリティが低下する可能性があります。本当に削除しますか？",
    "successMessage": "認証アプリを使用した二段階認証が削除されました。",
    "title": "二段階認証の削除"
   },
   "successMessage": "二段階認証が有効になりました。サインイン時には、この認証アプリからの検証コードを追加のステップとして入力する必要があります。",
   "title": "認証アプリの追加",
   "verifySubtitle": "認証アプリで生成された検証コードを入力してください。",
   "verifyTitle": "検証コード"
  },
  "mobileButton__menu": "メニュー",
  "navbar": {
   "account": "プロフィール",
   "apiKeys": "APIキー",
   "billing": "請求",
   "description": "アカウント情報管理",
   "security": "セキュリティ",
   "title": "アカウント"
  },
  "passkeyScreen": {
   "removeResource": {
    "messageLine1": "{{name}} はこのアカウントから削除されます。",
    "title": "パスキーの削除"
   },
   "subtitle__rename": "見つけやすくするために、パスキー名を変更できます。",
   "title__rename": "パスキー名の変更"
  },
  "passwordPage": {
   "checkboxInfoText__signOutOfOtherSessions": "古いパスワードを使用している可能性のある全てのデバイスからサインアウトすることをお勧めします。",
   "readonly": "現在、エンタープライズ接続のみでサインインしているため、パスワードは編集できません。",
   "successMessage__set": "パスワードが設定されました。",
   "successMessage__signOutOfOtherSessions": "他の全てのデバイスからサインアウトされました。",
   "successMessage__update": "パスワードが更新されました。",
   "title__set": "パスワードの設定",
   "title__update": "パスワードの更新"
  },
  "phoneNumberPage": {
   "infoText": "この電話番号には検証コードが含まれたテキストメッセージが送信されます。メッセージおよびデータ料金が発生する場合があります。",
   "removeResource": {
    "messageLine1": "{{identifier}}はこのアカウントから削除されます。",
    "messageLine2": "この電話番号を使用してのサインインはできなくなります。",
    "successMessage": "{{phoneNumber}}がアカウントから削除されました。",
    "title": "電話番号の削除"
   },
   "successMessage": "{{identifier}}がアカウントに追加されました。",
   "title": "電話番号の追加",
   "verifySubtitle": "{{identifier}}に送信された検証コードを入力してください",
   "verifyTitle": "電話番号の確認"
  },
  "plansPage": {
   "title": "プラン"
  },
  "profilePage": {
   "fileDropAreaHint": "推奨サイズ 1:1、最大 10MB",
   "imageFormDestructiveActionSubtitle": "削除",
   "imageFormSubtitle": "アップロード",
   "imageFormTitle": "プロフィール画像",
   "readonly": "プロフィール情報はエンタープライズ接続によって提供されており、編集できません。",
   "successMessage": "プロフィールが更新されました。",
   "title": "プロフィールの更新"
  },
  "start": {
   "activeDevicesSection": {
    "destructiveAction": "デバイスからサインアウト",
    "title": "アクティブなデバイス"
   },
   "connectedAccountsSection": {
    "actionLabel__connectionFailed": "再接続",
    "actionLabel__reauthorize": "今すぐ認証",
    "destructiveActionTitle": "削除",
    "primaryButton": "アカウントを連携する",
    "subtitle__disconnected": "このアカウントは切断されています。",
    "subtitle__reauthorize": "必要なスコープが更新され、機能が制限されている可能性があります。問題を避けるために、このアプリケーションを再認証してください。",
    "title": "連携アカウント"
   },
   "dangerSection": {
    "deleteAccountButton": "アカウントの削除",
    "title": "アカウントの削除"
   },
   "emailAddressesSection": {
    "destructiveAction": "メールアドレスの削除",
    "detailsAction__nonPrimary": "プライマリに設定する",
    "detailsAction__primary": "確認を完了する",
    "detailsAction__unverified": "確認する",
    "primaryButton": "メールアドレスの追加",
    "title": "メールアドレス"
   },
   "enterpriseAccountsSection": {
    "primaryButton": "アカウントを連携する",
    "title": "エンタープライズアカウント"
   },
   "headerTitle__account": "プロフィール詳細",
   "headerTitle__security": "セキュリティ",
   "mfaSection": {
    "backupCodes": {
     "actionLabel__regenerate": "コードを再生成",
     "headerTitle": "バックアップコード",
     "subtitle__regenerate": "安全な新しいバックアップコードを取得します。以前のバックアップコードは削除され、使用することはできません。",
     "title__regenerate": "バックアップコードの再生成"
    },
    "phoneCode": {
     "actionLabel__setDefault": "デフォルトに設定",
     "destructiveActionLabel": "削除"
    },
    "primaryButton": "二段階認証を追加する",
    "title": "二段階認証",
    "totp": {
     "destructiveActionTitle": "削除",
     "headerTitle": "認証アプリケーション"
    }
   },
   "passkeysSection": {
    "menuAction__destructive": "削除",
    "menuAction__rename": "名前を変更",
    "primaryButton": "パスキーを追加",
    "title": "パスキー"
   },
   "passwordSection": {
    "primaryButton__setPassword": "パスワードを設定する",
    "primaryButton__updatePassword": "パスワードを変更する",
    "title": "パスワード"
   },
   "phoneNumbersSection": {
    "destructiveAction": "電話番号の削除",
    "detailsAction__nonPrimary": "プライマリに設定する",
    "detailsAction__primary": "確認を完了する",
    "detailsAction__unverified": "電話番号を確認する",
    "primaryButton": "電話番号の追加",
    "title": "電話番号"
   },
   "profileSection": {
    "primaryButton": "プロフィールを更新",
    "title": "プロフィール"
   },
   "usernameSection": {
    "primaryButton__setUsername": "ユーザー名の設定",
    "primaryButton__updateUsername": "ユーザー名の変更",
    "title": "ユーザー名"
   },
   "web3WalletsSection": {
    "destructiveAction": "ウォレットの削除",
    "detailsAction__nonPrimary": "プライマリに設定する",
    "primaryButton": "ウォレットを接続",
    "title": "Web3ウォレット",
    "web3SelectSolanaWalletScreen": {
     "subtitle": "アカウントに接続する Solana ウォレットを選択してください。",
     "title": "Solana ウォレットを追加"
    }
   }
  },
  "usernamePage": {
   "successMessage": "ユーザー名が更新されました。",
   "title__set": "ユーザー名の設定",
   "title__update": "ユーザー名の更新"
  },
  "web3WalletPage": {
   "removeResource": {
    "messageLine1": "{{identifier}}はこのアカウントから削除されます。",
    "messageLine2": "このWeb3ウォレットを使用してのサインインはできなくなります。",
    "successMessage": "{{web3Wallet}}がアカウントから削除されました。",
    "title": "Web3ウォレットの削除"
   },
   "subtitle__availableWallets": "アカウントに接続するWeb3ウォレットを選択してください。",
   "subtitle__unavailableWallets": "利用可能なWeb3ウォレットはありません。",
   "successMessage": "ウォレットがアカウントに追加されました。",
   "title": "Web3ウォレットの追加",
   "web3WalletButtonsBlockButton": "{{provider|titleize}}"
  }
 },
 "web3SolanaWalletButtons": {
  "connect": "{{walletName}} で接続",
  "continue": "{{walletName}} で続行",
  "noneAvailable": "Solana Web3 ウォレットが検出されませんでした。Web3 に対応した {{ solanaWalletsLink || link(\"ウォレット拡張機能\") }} をインストールしてください。"
 }
};

export const clerk: LocalizationResource = account;
