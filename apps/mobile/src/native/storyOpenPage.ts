type Page<T extends {id:string},C>={stories:T[];next:C|null};
/** Open by explicit ID without a second network round trip after the listing responds.
 * The exact lookup owns access to the selected item. A general listing can
 * never restore it if the exact lookup returned missing or failed.
 */
export async function readOpenedStoryPage<T extends {id:string},C>(
 readPage:()=>Promise<Page<T,C>>,
 readExact:(()=>Promise<Page<T,C>>)|undefined,
 storyId:string|undefined,
):Promise<Page<T,C>>{
 if(!readExact||!storyId)return readPage();
 const [listing,selected]=await Promise.allSettled([
  Promise.resolve().then(readPage),
  Promise.resolve().then(readExact),
 ]);
 if(listing.status==="rejected"&&selected.status==="rejected")throw listing.reason;
 const page=listing.status==="fulfilled"?listing.value:{stories:[],next:null};
 const approved=selected.status==="fulfilled"?selected.value.stories.find(story=>story.id===storyId):undefined;
 const others=page.stories.filter(story=>story.id!==storyId);
 return {stories:approved?[...others,approved]:others,next:page.next};
}
