import {localDateNow,longDate} from '../../../shared/displayTime';

export function chatDayLabel(at:number|undefined,today:string,timezone:string){
 if(at===undefined||!Number.isFinite(at))return 'Earlier messages';
 const date=localDateNow(new Date(at),timezone);
 if(date===today)return 'Today';
 const yesterday=new Date(`${today}T12:00:00Z`);yesterday.setUTCDate(yesterday.getUTCDate()-1);
 return date===yesterday.toISOString().slice(0,10)?'Yesterday':longDate(date);
}
export function chatTime(at:number|undefined,timezone:string){
 return at===undefined||!Number.isFinite(at)?'Time unavailable':new Intl.DateTimeFormat('en-US',{timeZone:timezone,hour:'numeric',minute:'2-digit'}).format(new Date(at));
}
