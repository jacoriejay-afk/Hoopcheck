"use client";

import {useLanguage} from "./LanguageProvider";

const copy={
  en:"Skip to content",es:"Saltar al contenido",fr:"Aller au contenu",de:"Zum Inhalt springen",
  tr:"İçeriğe geç",pt:"Ir para o conteúdo",it:"Vai al contenuto",el:"Μετάβαση στο περιεχόμενο",
  ar:"انتقل إلى المحتوى",ru:"Перейти к содержимому",az:"Məzmuna keç",pl:"Przejdź do treści",
  zh:"跳转到内容",ja:"コンテンツへ移動",sr:"Preskoči na sadržaj",
  fi:"Siirry sisältöön",he:"דילוג לתוכן",lt:"Pereiti prie turinio",uk:"Перейти до вмісту",
} as const;

export default function SkipToContent() {
  const {language}=useLanguage();
  return <a className="hc-skip-to-content" href="#hoopcheck-main-content">{copy[language]??copy.en}</a>;
}
