import type {MarketDivision} from "./player-market-client";
const copy:Record<string,readonly [string,string,string,string]>={
 en:["All","Men’s","Women’s","Division not listed"],es:["Todos","Masculino","Femenino","División no indicada"],
 fr:["Tous","Hommes","Femmes","Division non renseignée"],de:["Alle","Herren","Damen","Division nicht angegeben"],
 tr:["Tümü","Erkekler","Kadınlar","Kategori belirtilmedi"],pt:["Todos","Masculino","Feminino","Divisão não indicada"],
 it:["Tutti","Maschile","Femminile","Divisione non indicata"],el:["Όλα","Ανδρών","Γυναικών","Δεν αναφέρεται κατηγορία"],
 ar:["الكل","الرجال","السيدات","القسم غير محدد"],ru:["Все","Мужчины","Женщины","Дивизион не указан"],
 az:["Hamısı","Kişilər","Qadınlar","Bölmə göstərilməyib"],pl:["Wszystkie","Mężczyźni","Kobiety","Dywizja nie podana"],
 zh:["全部","男子","女子","未注明组别"],ja:["すべて","男子","女子","区分未記載"],
 sr:["Sve","Muškarci","Žene","Divizija nije navedena"],fi:["Kaikki","Miehet","Naiset","Sarjaa ei ole ilmoitettu"],
 he:["הכול","גברים","נשים","הקטגוריה לא צוינה"],lt:["Visi","Vyrai","Moterys","Divizionas nenurodytas"],
 uk:["Усі","Чоловіки","Жінки","Дивізіон не вказано"]
};
export function marketDivisionLabel(language:string,division:MarketDivision|null|undefined):string{
 const labels=copy[language]??copy.en;
 return labels[division==="all"?0:division==="mens"?1:division==="womens"?2:3];
}
