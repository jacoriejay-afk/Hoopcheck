import {countryFlag} from "../countryFlag.ts";

type PublicStop={country:unknown;is_public?:unknown};

/** An on-screen suggestion only: never use private stops, residence, nationality or inferred travel. */
export function careerSpotlightCountry(rows:readonly PublicStop[]):string|null {
 for(const row of rows){
  if(row.is_public!==true||typeof row.country!=="string")continue;
  const country=row.country.trim().replace(/\s+/g," ");
  if(country.length<3||country.length>70||/[\p{Cc}\p{Cf}]/u.test(country)||!countryFlag(country))continue;
  return country;
 }
 return null;
}

const copy={
 en:["Share a career moment","Want to share a photo, clip or story from playing in {country}?","Create a post"],
 es:["Comparte un momento de tu carrera","¿Quieres compartir una foto, un vídeo o una historia de cuando jugabas en {country}?","Crear una publicación"],
 fr:["Partagez un moment de votre carrière","{country} : une photo, une vidéo ou une histoire à partager ?","Créer une publication"],
 de:["Teile einen Moment deiner Karriere","Möchtest du ein Foto, einen Clip oder eine Geschichte aus deiner Zeit in {country} teilen?","Beitrag erstellen"],
 tr:["Kariyerinden bir an paylaş","{country}: Orada oynadığın dönemden bir fotoğraf, video veya hikâye paylaşmak ister misin?","Gönderi oluştur"],
 pt:["Partilha um momento da tua carreira","Queres partilhar uma foto, um vídeo ou uma história da tua passagem por {country}?","Criar publicação"],
 it:["Condividi un momento della tua carriera","Vuoi condividere una foto, un video o un ricordo di quando giocavi in {country}?","Crea un post"],
 el:["Μοιράσου μια στιγμή από την καριέρα σου","{country}: Θέλεις να μοιραστείς μια φωτογραφία, ένα βίντεο ή μια ιστορία από τότε που έπαιζες εκεί;","Δημιουργία ανάρτησης"],
 ar:["شارك لحظة من مسيرتك","هل تود مشاركة صورة أو مقطع أو قصة من أيام لعبك في {country}؟","إنشاء منشور"],
 ru:["Поделитесь моментом из своей карьеры","Хотите показать фото, видео или рассказать историю о том, как вы играли в этой стране: {country}?","Создать публикацию"],
 az:["Karyerandan bir an paylaş","{country} — burada oynadığın vaxtdan bir foto, video və ya hekayə paylaşmaq istəyirsən?","Paylaşım yarat"],
 pl:["Podziel się chwilą ze swojej kariery","Chcesz pokazać zdjęcie, film lub historię z gry w tym kraju: {country}?","Utwórz post"],
 zh:["分享你的职业生涯片段","想分享你在{country}打球时的照片、视频或故事吗？","创建帖子"],
 ja:["キャリアの思い出をシェア","{country}でプレーしていた頃の写真や動画、エピソードを共有しませんか？","投稿を作成"],
 sr:["Podeli trenutak iz karijere","Želiš li da podeliš fotografiju, snimak ili priču iz perioda kada si igrao u ovoj zemlji: {country}?","Napravi objavu"],
 fi:["Jaa hetki uraltasi","Haluatko jakaa kuvan, videon tai tarinan pelivuosiltasi tässä maassa: {country}?","Luo julkaisu"],
 he:["שתפו רגע מהקריירה","רוצים לשתף תמונה, סרטון או סיפור מהתקופה שבה שיחקתם ב{country}?","יצירת פוסט"],
 lt:["Pasidalyk karjeros akimirka","Nori pasidalyti nuotrauka, vaizdo įrašu ar istorija iš laikų, kai žaidei šioje šalyje: {country}?","Sukurti įrašą"],
 uk:["Поділіться моментом зі своєї кар’єри","Хочете показати фото, відео або розповісти історію про гру в цій країні: {country}?","Створити допис"],
} as const;

export function careerSpotlightCopy(language:string,country:string){
 const key=language.toLowerCase().split("-")[0] as keyof typeof copy;
 const [title,prompt,action]=Object.prototype.hasOwnProperty.call(copy,key)?copy[key]:copy.en;
 // Keep the country’s text direction independent of the surrounding locale.
 return {title,prompt:prompt.replace("{country}",()=>"\u2068"+country+"\u2069"),action};
}
