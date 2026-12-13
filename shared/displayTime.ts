export function localDateNow(now:Date,timezone:string):string{
 return new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
export function longDate(date:string):string{
 const value=new Date(`${date}T12:00:00Z`);
 return Number.isNaN(value.getTime())||value.toISOString().slice(0,10)!==date?date:new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'long',day:'numeric',year:'numeric'}).format(value);
}
export function localDateTime(timestamp:string,timezone:string):string{
 return new Intl.DateTimeFormat('en-US',{timeZone:timezone,month:'long',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZoneName:'short'}).format(new Date(timestamp));
}
export function greetingAt(timestamp:string|undefined,timezone:string):string{
 const hour=timestamp?Number(new Intl.DateTimeFormat('en-GB',{timeZone:timezone,hour:'numeric',hourCycle:'h23'}).format(new Date(timestamp))):9;
 return hour<12?'Good morning':hour<17?'Good afternoon':'Good evening';
}
export function readableDates(text:string,timezone='America/Toronto'):string{
 return text.split(/(https?:\/\/\S+|`[^`]*`)/g).map(part=>/^https?:\/\/|^`/.test(part)?part:part.replace(/\b\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?\b/g,value=>{
  if(Number.isNaN(Date.parse(value))||longDate(value.slice(0,10))===value.slice(0,10))return value;
  return value.includes('T')?localDateTime(value,timezone):longDate(value);
 })).join('');
}
