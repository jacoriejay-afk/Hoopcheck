// Shared labels for the four user-facing settings destinations. No permissions.
const keys = ["account", "notifications", "privacy", "about"] as const;
type Section = typeof keys[number];
type Titles = readonly [string, string, string, string];
const titles = {
 en:["Account","Notifications","Privacy","About"],
 es:["Cuenta","Notificaciones","Privacidad","Acerca de"],
 fr:["Compte","Notifications","Confidentialité","À propos"],
 de:["Konto","Benachrichtigungen","Datenschutz","Über die App"],
 tr:["Hesap","Bildirimler","Gizlilik","Hakkında"],
 pt:["Conta","Notificações","Privacidade","Sobre"],
 it:["Account","Notifiche","Privacy","Informazioni"],
 el:["Λογαριασμός","Ειδοποιήσεις","Απόρρητο","Σχετικά"],
 ar:["الحساب","الإشعارات","الخصوصية","حول التطبيق"],
 ru:["Аккаунт","Уведомления","Конфиденциальность","О приложении"],
 az:["Hesab","Bildirişlər","Məxfilik","Tətbiq haqqında"],
 pl:["Konto","Powiadomienia","Prywatność","O aplikacji"],
 zh:["账号","通知","隐私","关于"],
 ja:["アカウント","通知","プライバシー","アプリについて"],
 sr:["Налог","Обавештења","Приватност","О апликацији"],
 fi:["Tili","Ilmoitukset","Tietosuoja","Tietoja"],
 he:["חשבון","התראות","פרטיות","אודות"],
 lt:["Paskyra","Pranešimai","Privatumas","Apie programėlę"],
 uk:["Обліковий запис","Сповіщення","Конфіденційність","Про застосунок"],
} as const satisfies Record<string,Titles>;
export function settingsSectionTitle(language:string, section:Section):string {
 const localized=Object.hasOwn(titles,language)?titles[language as keyof typeof titles]:titles.en;
 return localized[keys.indexOf(section)] ?? "";
}
