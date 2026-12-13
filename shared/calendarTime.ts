export function localEventTime(date:string,time:string,zone:string):string {
  const target=Date.parse(`${date}T${time}:00Z`);
  let value=target;
  const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  for(let i=0;i<4;i++){
    const p=Object.fromEntries(formatter.formatToParts(new Date(value)).map(x=>[x.type,x.value]));
    const actual=Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
    if(actual===target)return new Date(value).toISOString();
    value+=target-actual;
  }
  throw new Error('That time falls in a daylight-saving clock gap. Choose another time.');
}

// Keep stored event timestamps in the student's offset, as existing voice
// commitment-editing helpers expect, while preserving the exact instant.
export function calendarTimestamp(timestamp:string,zone:string):string{
  const instant=new Date(timestamp);
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZoneName:'longOffset'}).formatToParts(instant).map(x=>[x.type,x.value]));
  const offset=p.timeZoneName==='GMT'?'Z':p.timeZoneName.replace('GMT','');
  const ms=instant.getUTCMilliseconds();
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${ms?`.${String(ms).padStart(3,'0')}`:''}${offset}`;
}
