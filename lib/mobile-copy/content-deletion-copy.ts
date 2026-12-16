const keys=["deleteComment","deleteReply","commentBody","working","deleted","unconfirmed"] as const;
type Key=typeof keys[number];
const rows:Record<string,string>={
en:"Delete comment?|Delete reply?|This can’t be undone. Replies by other members stay in the thread.|Removing…|Removed from HoopCheck.|Removal couldn’t be confirmed. Refresh before trying again.",
es:"¿Eliminar el comentario?|¿Eliminar la respuesta?|No se puede deshacer. Las respuestas de otros miembros permanecen en el hilo.|Eliminando…|Eliminado de HoopCheck.|No se pudo confirmar la eliminación. Actualiza antes de volver a intentarlo.",
fr:"Supprimer le commentaire ?|Supprimer la réponse ?|Cette action est irréversible. Les réponses des autres membres restent dans la discussion.|Suppression…|Supprimé de HoopCheck.|La suppression n’a pas pu être confirmée. Actualisez avant de réessayer.",
de:"Kommentar löschen?|Antwort löschen?|Das lässt sich nicht rückgängig machen. Antworten anderer Mitglieder bleiben erhalten.|Wird entfernt…|Aus HoopCheck entfernt.|Das Entfernen konnte nicht bestätigt werden. Aktualisiere die Ansicht, bevor du es erneut versuchst.",
tr:"Yorum silinsin mi?|Yanıt silinsin mi?|Bu işlem geri alınamaz. Diğer üyelerin yanıtları konuşmada kalır.|Kaldırılıyor…|HoopCheck’ten kaldırıldı.|Kaldırma doğrulanamadı. Tekrar denemeden önce yenile.",
pt:"Eliminar o comentário?|Eliminar a resposta?|Esta ação não pode ser desfeita. As respostas de outros membros permanecem na conversa.|A remover…|Removido do HoopCheck.|Não foi possível confirmar a remoção. Atualize antes de voltar a tentar.",
it:"Eliminare il commento?|Eliminare la risposta?|L’azione è irreversibile. Le risposte degli altri membri rimangono nella discussione.|Rimozione…|Rimosso da HoopCheck.|Impossibile confermare la rimozione. Aggiorna prima di riprovare.",
el:"Να διαγραφεί το σχόλιο;|Να διαγραφεί η απάντηση;|Η ενέργεια δεν αναιρείται. Οι απαντήσεις άλλων μελών παραμένουν στη συζήτηση.|Αφαίρεση…|Αφαιρέθηκε από το HoopCheck.|Η αφαίρεση δεν επιβεβαιώθηκε. Ανανεώστε πριν δοκιμάσετε ξανά.",
ar:"حذف التعليق؟|حذف الرد؟|لا يمكن التراجع عن هذا الإجراء. تبقى ردود الأعضاء الآخرين في المحادثة.|تجري الإزالة…|تمت الإزالة من HoopCheck.|تعذر تأكيد الإزالة. حدّث الصفحة قبل المحاولة مجددًا.",
ru:"Удалить комментарий?|Удалить ответ?|Это действие нельзя отменить. Ответы других участников останутся в обсуждении.|Удаление…|Удалено из HoopCheck.|Не удалось подтвердить удаление. Обновите страницу перед повторной попыткой.",
az:"Şərh silinsin?|Cavab silinsin?|Bu əməliyyatı geri qaytarmaq olmur. Digər üzvlərin cavabları müzakirədə qalır.|Silinir…|HoopCheck-dən silindi.|Silinmə təsdiqlənmədi. Yenidən cəhd etməzdən əvvəl yenilə.",
pl:"Usunąć komentarz?|Usunąć odpowiedź?|Nie można tego cofnąć. Odpowiedzi innych członków pozostaną w wątku.|Usuwanie…|Usunięto z HoopCheck.|Nie udało się potwierdzić usunięcia. Odśwież przed ponowną próbą.",
zh:"删除评论？|删除回复？|此操作无法撤销。其他成员的回复会保留在讨论中。|正在移除…|已从 HoopCheck 移除。|无法确认是否已移除。请刷新后再试。",
ja:"コメントを削除しますか？|返信を削除しますか？|この操作は取り消せません。他のメンバーの返信はスレッドに残ります。|削除中…|HoopCheckから削除されました。|削除を確認できませんでした。再試行する前に更新してください。",
sr:"Obrisati komentar?|Obrisati odgovor?|Ovo se ne može opozvati. Odgovori drugih članova ostaju u diskusiji.|Uklanjanje…|Uklonjeno iz HoopCheck-a.|Uklanjanje nije potvrđeno. Osveži pre ponovnog pokušaja.",
fi:"Poistetaanko kommentti?|Poistetaanko vastaus?|Toimintoa ei voi perua. Muiden jäsenten vastaukset jäävät ketjuun.|Poistetaan…|Poistettu HoopCheckista.|Poistoa ei voitu vahvistaa. Päivitä näkymä ennen uutta yritystä.",
he:"למחוק את התגובה?|למחוק את התשובה?|אי אפשר לבטל פעולה זו. תשובות של חברים אחרים יישארו בשרשור.|מסירים…|הוסר מ-HoopCheck.|לא ניתן היה לאמת את ההסרה. רעננו לפני ניסיון נוסף.",
lt:"Ištrinti komentarą?|Ištrinti atsakymą?|Šio veiksmo atšaukti negalima. Kitų narių atsakymai lieka diskusijoje.|Šalinama…|Pašalinta iš „HoopCheck“.|Nepavyko patvirtinti pašalinimo. Prieš bandydami dar kartą atnaujinkite rodinį.",
uk:"Видалити коментар?|Видалити відповідь?|Цю дію не можна скасувати. Відповіді інших учасників залишаться в обговоренні.|Видалення…|Видалено з HoopCheck.|Не вдалося підтвердити видалення. Оновіть сторінку перед повторною спробою.",
};
const decoded=Object.fromEntries(Object.entries(rows).map(([locale,row])=>[locale,row.split("|")]));
export function contentDeletionText(language:string,key:Key) {
  return (decoded[language]??decoded.en)[keys.indexOf(key)];
}
export const contentDeletionLanguages=Object.keys(rows);
