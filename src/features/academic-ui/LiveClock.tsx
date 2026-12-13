import {useEffect,useMemo,useState} from 'react';
import {localDateTime} from '../../../shared/displayTime';
export function LiveClock({timezone,serverTime}:{timezone:string;serverTime?:string}){
 const offset=useMemo(()=>serverTime?Date.parse(serverTime)-Date.now():0,[serverTime]);
 const [instant,setInstant]=useState(()=>Date.now());
 useEffect(()=>{const timer=setInterval(()=>setInstant(Date.now()),1000);return()=>clearInterval(timer);},[]);
 const now=new Date(instant+offset).toISOString();
 return <time className="live-clock" dateTime={now} title={timezone} aria-label="Current date and time">{localDateTime(now,timezone)}</time>;
}
