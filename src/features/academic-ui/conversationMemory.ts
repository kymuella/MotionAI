import type {VoiceAssistantCard,VoiceCommandResult} from '../../api';

export interface ChatTurn {role:'user'|'assistant';text:string;at?:number;card?:VoiceAssistantCard;source?:'voiceos'}
export interface ConversationMemory {id:string;history:ChatTurn[];response?:VoiceCommandResult|null}
type MemoryStorage=Pick<Storage,'getItem'|'setItem'>;
export const CHAT_HISTORY_LIMIT=500;

export function readConversation(key:string,persistent:MemoryStorage,legacy?:MemoryStorage):ConversationMemory|null{
 for(const storage of [persistent,legacy]){
  if(!storage)continue;
  try{
   const value=JSON.parse(storage.getItem(key)||'null');
   if(typeof value?.id!=='string'||!value.id||!Array.isArray(value.history))continue;
   const history:ChatTurn[]=value.history.filter((turn:ChatTurn)=>turn&&['user','assistant'].includes(turn.role)&&typeof turn.text==='string').slice(-CHAT_HISTORY_LIMIT).map((turn:ChatTurn)=>({...turn,at:typeof turn.at==='number'&&Number.isFinite(turn.at)&&Math.abs(turn.at)<=8.64e15?turn.at:undefined}));
   // Restoring a transcript must not revive an old confirmation or approval.
   const response=value.response?.status==='done'&&!value.response.schedule?.needsApproval?value.response:null;
   return {id:value.id,history,response};
  }catch{/* Try the previous tab-only storage if the persistent copy is unavailable. */}
 }
 return null;
}
export function writeConversation(key:string,memory:ConversationMemory,storage:MemoryStorage):boolean{
 try{storage.setItem(key,JSON.stringify({...memory,history:memory.history.slice(-CHAT_HISTORY_LIMIT),response:memory.response?.status==='done'&&!memory.response.schedule?.needsApproval?memory.response:null}));return true;}catch{return false;}
}
