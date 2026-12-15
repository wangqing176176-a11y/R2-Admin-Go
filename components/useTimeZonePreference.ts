"use client";

import { useCallback, useSyncExternalStore } from "react";
import { TIME_ZONE_STORE_KEY, validTimeZone } from "@/lib/time-zone";

const EVENT = "r2-time-zone-change";
const snapshot = () => {
  try { const value=localStorage.getItem(TIME_ZONE_STORE_KEY);return validTimeZone(value)?value:"system"; } catch { return "system"; }
};
const subscribe = (callback:()=>void) => {
  const storage = (event:StorageEvent) => { if(event.key===null || event.key===TIME_ZONE_STORE_KEY)callback(); };
  window.addEventListener(EVENT,callback);
  window.addEventListener("storage",storage);
  window.addEventListener("focus",callback);
  return ()=>{window.removeEventListener(EVENT,callback);window.removeEventListener("storage",storage);window.removeEventListener("focus",callback);};
};
let sessionPreference: string | null = null;
const clientSnapshot=()=>sessionPreference ?? snapshot();
export default function useTimeZonePreference(){
  const timeZonePreference=useSyncExternalStore(subscribe,clientSnapshot,()=>"system");
  const setTimeZonePreference=useCallback((value:string)=>{
    if(value!=="system"&&!validTimeZone(value))return;
    try {localStorage.setItem(TIME_ZONE_STORE_KEY,value);sessionPreference=null;}catch{sessionPreference=value;}
    window.dispatchEvent(new Event(EVENT));
  },[]);
  return {timeZonePreference,timeZone:timeZonePreference==="system"?undefined:timeZonePreference,setTimeZonePreference};
}
