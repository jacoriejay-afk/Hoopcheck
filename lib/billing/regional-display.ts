// Display-only: language never selects a billing currency or changes a price.
export const regionalBillingCopy = {
  "en": [
    "US dollar reference prices. Your actual price, currency and applicable taxes are confirmed at checkout.",
    "Store prices come from your billing provider. Review the final charge before confirming."
  ],
  "es": [
    "Precios de referencia en dólares estadounidenses. El precio final, la moneda y los impuestos aplicables se confirman al pagar.",
    "Los precios de la tienda los proporciona tu proveedor de pagos. Revisa el importe final antes de confirmar."
  ],
  "fr": [
    "Prix indicatifs en dollars américains. Le prix réel, la devise et les taxes applicables sont confirmés lors du paiement.",
    "Les prix de la boutique proviennent de votre fournisseur de paiement. Vérifiez le montant final avant de confirmer."
  ],
  "de": [
    "Referenzpreise in US-Dollar. Der tatsächliche Preis, die Währung und anfallende Steuern werden beim Bezahlen bestätigt.",
    "Die Store-Preise stammen von Ihrem Zahlungsanbieter. Prüfen Sie den endgültigen Betrag vor der Bestätigung."
  ],
  "tr": [
    "ABD doları cinsinden referans fiyatlar. Gerçek fiyat, para birimi ve geçerli vergiler ödeme sırasında onaylanır.",
    "Mağaza fiyatlarını ödeme sağlayıcınız belirler. Onaylamadan önce son tutarı kontrol edin."
  ],
  "pt": [
    "Preços de referência em dólares dos EUA. O preço real, a moeda e os impostos aplicáveis são confirmados no pagamento.",
    "Os preços da loja são fornecidos pelo prestador de pagamentos. Reveja o valor final antes de confirmar."
  ],
  "it": [
    "Prezzi di riferimento in dollari USA. Il prezzo effettivo, la valuta e le imposte applicabili sono confermati al pagamento.",
    "I prezzi dello store provengono dal fornitore di pagamento. Verifica l'importo finale prima di confermare."
  ],
  "el": [
    "Τιμές αναφοράς σε δολάρια ΗΠΑ. Η τελική τιμή, το νόμισμα και οι ισχύοντες φόροι επιβεβαιώνονται κατά την πληρωμή.",
    "Οι τιμές του καταστήματος προέρχονται από τον πάροχο πληρωμών. Ελέγξτε την τελική χρέωση πριν επιβεβαιώσετε."
  ],
  "ar": [
    "أسعار مرجعية بالدولار الأمريكي. يتم تأكيد السعر الفعلي والعملة والضرائب المطبقة عند الدفع.",
    "أسعار المتجر مقدمة من مزود الدفع. راجع المبلغ النهائي قبل التأكيد."
  ],
  "ru": [
    "Справочные цены в долларах США. Фактическая цена, валюта и применимые налоги подтверждаются при оплате.",
    "Цены магазина предоставляются платёжным сервисом. Проверьте итоговую сумму перед подтверждением."
  ],
  "az": [
    "ABŞ dolları ilə istinad qiymətləri. Faktiki qiymət, valyuta və tətbiq olunan vergilər ödəniş zamanı təsdiqlənir.",
    "Mağaza qiymətləri ödəniş provayderiniz tərəfindən təqdim olunur. Təsdiqləməzdən əvvəl yekun məbləği yoxlayın."
  ],
  "pl": [
    "Ceny orientacyjne w dolarach amerykańskich. Rzeczywista cena, waluta i obowiązujące podatki są potwierdzane przy płatności.",
    "Ceny w sklepie podaje dostawca płatności. Sprawdź ostateczną kwotę przed potwierdzeniem."
  ],
  "zh": [
    "参考价格以美元标示。实际价格、币种和适用税费将在结账时确认。",
    "商店价格由您的支付服务提供商提供。确认前请核对最终扣款金额。"
  ],
  "ja": [
    "米ドルでの参考価格です。実際の価格、通貨、適用される税金は決済時に確認されます。",
    "ストアの価格は決済事業者から提供されます。確定前に最終請求額をご確認ください。"
  ],
  "sr": [
    "Referentne cene u američkim dolarima. Stvarna cena, valuta i primenljivi porezi potvrđuju se pri plaćanju.",
    "Cene u prodavnici pruža vaš pružalac usluga plaćanja. Proverite konačan iznos pre potvrde."
  ],
  "fi": [
    "Viitehinnat Yhdysvaltain dollareina. Todellinen hinta, valuutta ja sovellettavat verot vahvistetaan maksun yhteydessä.",
    "Kaupan hinnat tulevat maksupalveluntarjoajalta. Tarkista lopullinen veloitus ennen vahvistamista."
  ],
  "he": [
    "מחירי ייחוס בדולר ארה״ב. המחיר בפועל, המטבע והמסים החלים יאושרו בעת התשלום.",
    "מחירי החנות מסופקים על ידי ספק התשלום. בדקו את סכום החיוב הסופי לפני האישור."
  ],
  "lt": [
    "Orientacinės kainos JAV doleriais. Faktinė kaina, valiuta ir taikomi mokesčiai patvirtinami atsiskaitant.",
    "Parduotuvės kainas pateikia mokėjimų paslaugų teikėjas. Prieš patvirtindami patikrinkite galutinę sumą."
  ],
  "uk": [
    "Довідкові ціни в доларах США. Фактична ціна, валюта й застосовні податки підтверджуються під час оплати.",
    "Ціни магазину надає платіжний сервіс. Перевірте остаточну суму перед підтвердженням."
  ]
} as const;
const locales = {"en":"en-US","es":"es-ES","fr":"fr-FR","de":"de-DE","tr":"tr-TR","pt":"pt-PT","it":"it-IT","el":"el-GR","ar":"ar","ru":"ru-RU","az":"az-AZ","pl":"pl-PL","zh":"zh-CN","ja":"ja-JP","sr":"sr-RS","fi":"fi-FI","he":"he-IL","lt":"lt-LT","uk":"uk-UA"} as const;
export function billingDisclosure(language:string,kind:"reference"|"store"){
 const key=Object.hasOwn(regionalBillingCopy,language)?language as keyof typeof regionalBillingCopy:"en";
 return regionalBillingCopy[key][kind==="reference"?0:1];
}
export function formatUsdReference(language:string,approved:string){
 if(!/^\$\d+\.\d{2}$/.test(approved))throw Error("Unapproved reference price format.");
 const key=Object.hasOwn(locales,language)?language as keyof typeof locales:"en";
 return new Intl.NumberFormat(locales[key],{style:"currency",currency:"USD",currencyDisplay:"code",minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(approved.slice(1)));
}
