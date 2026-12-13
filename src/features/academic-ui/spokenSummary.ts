import type {VoiceCommandResult} from '../../api';

export function requestsFullReply(text:string){
 return /^(?:please\s+)?(?:read\s+(?:(?:all\s+of\s+)?(?:it|that|this)|the\s+(?:full\s+|whole\s+|entire\s+)?(?:reply|plan|schedule))(?:\s+(?:out loud|in full|to me|all))?|(?:give|show|tell)\s+me\s+(?:all\s+)?(?:the\s+)?(?:full\s+|complete\s+)?details|go\s+into\s+(?:more\s+)?detail|tell\s+me\s+everything)(?:\s+please)?[.!?]*$/i.test(text.trim());
}
export const wantsDetailedNarration=(text:string)=>requestsFullReply(text)||/\b(?:in (?:full )?detail|full (?:details|breakdown)|every detail)\b/i.test(text);

export function spokenSummary(result:VoiceCommandResult):string{
 const card=result.card;
 // Confirmations must clearly distinguish a proposed write from a saved one.
 if(result.status==='needs_confirmation'){
  const summary=result.pendingAction?.summary||result.reply;
  return summary.split(/\s+/).length<=65?summary:`I'm ready to ${result.pendingAction?.title.toLowerCase()||'save this update'}. Review the exact details on screen and confirm to save. Nothing has changed yet.`;
 }
 if(result.schedule){
  const schedule=result.schedule,count=schedule.changes.length;
  const state=schedule.status==='applied'?'I updated':'I prepared';
  const courses=[...new Set(schedule.changes.map(c=>c.course))].slice(0,2);
  const head=count?`${state} ${count} study-plan ${count===1?'change':'changes'}${courses.length?`, including ${courses.join(' and ')}`:''}.`:'Your study plan needs no session changes.';
  const approval=schedule.status==='pending'&&schedule.needsApproval?'Review the proposed changes and approve them when you are ready. Nothing has moved yet.':'The details are in chat.';
  const shortfall=schedule.unscheduledMinutes?` ${schedule.unscheduledMinutes} study minutes could not fit your availability.`:'';
  return `${head} ${approval}${shortfall}`;
 }
 if(result.speechSummary)return result.speechSummary;
 if(card?.kind==='briefing'){
  const first=card.focus[0],deadline=card.deadlines[0];
  return `Here's your plan: ${card.plannedMinutes} minutes across ${card.sessionCount} study ${card.sessionCount===1?'session':'sessions'}.${first?` Start with ${first.course}: ${first.title}.`:''}${deadline?` Keep an eye on ${deadline.course}, ${deadline.title}, due ${deadline.dueDate}.`:''} The full breakdown is on screen.`;
 }
 if(card?.kind==='agenda'){
  const total=card.events.length+card.flexible.length+card.moreCount;
  const names=[...new Set(card.events.map(e=>e.course==='Personal event'?e.title:e.course))].slice(0,2);
  return total?`Here's your calendar: ${total} ${total===1?'item':'items'}${names.length?`, including ${names.join(' and ')}`:''}.${card.flexible.length?' Flexible study tasks are listed separately.':''} The times and details are on screen.`:'Your calendar is clear for this period.';
 }
 const paragraphs=result.reply.trim().split(/(?<=[.!?])\s+(?=[A-Z])/);
 const short=paragraphs.slice(0,2).join(' '),words=short.split(/\s+/);
 return words.length>65?`${words.slice(0,60).join(' ')}… Details are in chat.`:short;
}
