import React,{useCallback,useEffect,useRef,useState} from "react";
import {CheckCircle2,Loader2,MessageCircle,ShieldCheck,AlertCircle} from "lucide-react";

declare global {
  interface Window {
    FB?: { init:(config:{appId:string;cookie:boolean;xfbml:boolean;version:string})=>void;
      login:(callback:(response:any)=>void,options:Record<string,unknown>)=>void };
    fbAsyncInit?:()=>void;
  }
}
type Props={supabase:any;tenantId:string;onConnected:()=>void};
const appId=String(import.meta.env.VITE_META_APP_ID||"");
const configId=String(import.meta.env.VITE_META_EMBEDDED_SIGNUP_CONFIG_ID||"");
const graphVersion=String(import.meta.env.VITE_META_GRAPH_API_VERSION||"v26.0");

export function WhatsAppEmbeddedSignup({supabase,tenantId,onConnected}:Props){
  const [sdkReady,setSdkReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [pin,setPin]=useState("");
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const stateRef=useRef("");
  const codeRef=useRef("");
  const finishRef=useRef<{phone_number_id:string;waba_id:string}|null>(null);
  const completingRef=useRef(false);

  const complete=useCallback(async()=>{
    if(!stateRef.current||!codeRef.current||!finishRef.current||completingRef.current)return;
    completingRef.current=true;setBusy(true);setError("");setNotice("تتحقق Sello من بيانات الربط وتسجل الرقم لدى Meta…");
    try{
      const {data,error:invokeError}=await supabase.functions.invoke("whatsapp-embedded-signup",{body:{
        action:"complete",tenant_id:tenantId,state:stateRef.current,code:codeRef.current,
        phone_number_id:finishRef.current.phone_number_id,waba_id:finishRef.current.waba_id,
        registration_pin:pin
      }});
      if(invokeError)throw invokeError;
      if(data?.error)throw new Error(data.error);
      setNotice(data?.message||"تم ربط WhatsApp بنجاح.");
      stateRef.current="";codeRef.current="";finishRef.current=null;
      onConnected();
    }catch(e){
      setError(e instanceof Error?e.message:"تعذر إكمال الربط مع Meta.");
      stateRef.current="";codeRef.current="";finishRef.current=null;
    }finally{completingRef.current=false;setBusy(false);}
  },[supabase,tenantId,pin,onConnected]);

  useEffect(()=>{
    const init=()=>{
      if(!window.FB||!appId)return;
      window.FB.init({appId,cookie:true,xfbml:false,version:graphVersion});
      setSdkReady(true);
    };
    if(window.FB)init();
    else{
      window.fbAsyncInit=init;
      let script=document.getElementById("sello-meta-sdk") as HTMLScriptElement|null;
      if(!script){
        script=document.createElement("script");script.id="sello-meta-sdk";
        script.src="https://connect.facebook.net/en_US/sdk.js";script.async=true;script.defer=true;script.crossOrigin="anonymous";
        script.onerror=()=>setError("تعذر تحميل نافذة Meta. تحقق من الاتصال بالإنترنت وإعدادات النطاق في Meta.");
        document.head.appendChild(script);
      }else script.addEventListener("load",init,{once:true});
    }
    const onMessage=(event:MessageEvent)=>{
      try{
        const origin=new URL(event.origin);
        if(origin.protocol!=="https:"||!origin.hostname.endsWith(".facebook.com"))return;
        const payload=typeof event.data==="string"?JSON.parse(event.data):event.data;
        if(payload?.type!=="WA_EMBEDDED_SIGNUP")return;
        if(payload.event==="FINISH"){
          const phone=String(payload.data?.phone_number_id||"");
          const waba=String(payload.data?.waba_id||"");
          if(!phone||!waba){setError("لم تُرجع Meta معرف الرقم وحساب WhatsApp. أعد المحاولة.");return;}
          finishRef.current={phone_number_id:phone,waba_id:waba};void complete();
        }else if(payload.event==="CANCEL"){
          setBusy(false);setError("تم إيقاف عملية الربط قبل اكتمالها. يمكنك المحاولة مجدداً.");
        }else if(payload.event==="ERROR"){
          setBusy(false);setError(String(payload.data?.error_message||"واجهت Meta مشكلة أثناء إعداد الحساب."));
        }
      }catch{/* Ignore unrelated messages from the page. */}
    };
    window.addEventListener("message",onMessage);
    return()=>window.removeEventListener("message",onMessage);
  },[complete]);

  useEffect(()=>{if(codeRef.current&&finishRef.current)void complete();},[complete]);

  const launch=()=>{
    if(!window.FB||!sdkReady||!appId||!configId)return;
    if(!/^\\d{6}$/.test(pin)){setError("اختر رمز PIN من 6 أرقام لتفعيل التحقق بخطوتين لرقم WhatsApp.");return;}
    setBusy(true);setError("");setNotice("جارٍ فتح تسجيل الدخول الآمن لدى Meta…");
    stateRef.current="";codeRef.current="";finishRef.current=null;completingRef.current=false;
    // Open the Meta dialog synchronously within the click gesture so popup blockers do not suppress it.
    window.FB.login((response:any)=>{
      const code=String(response?.authResponse?.code||"");
      if(!code){setBusy(false);setNotice("");setError("لم تُكمل تسجيل الدخول أو لم تمنح Meta الإذن المطلوب. يمكنك المحاولة مجدداً.");return;}
      codeRef.current=code;
      if(stateRef.current&&finishRef.current)void complete();
    },{
      config_id:configId,response_type:"code",override_default_response_type:true,extras:{}
    });
    void (async()=>{
      try{
        const {data,error:invokeError}=await supabase.functions.invoke("whatsapp-embedded-signup",{body:{action:"start",tenant_id:tenantId}});
        if(invokeError)throw invokeError;
        if(data?.error)throw new Error(data.error);
        stateRef.current=String(data.state||"");
        if(codeRef.current&&finishRef.current)void complete();
        setNotice("أكمل خطوات التحقق داخل نافذة Meta. لا تغلقها حتى تعود إلى Sello.");
      }catch(e){
        setBusy(false);setError(e instanceof Error?e.message:"تعذر تجهيز جلسة الربط الآمنة.");
      }
    })();
  };

  return <div className="mt-5 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4 sm:p-5">
    <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-emerald-700"><MessageCircle size={20}/></span><div className="min-w-0 flex-1"><h4 className="font-black text-slate-900">اربط واتساب شركتك مباشرة مع Meta</h4><p className="mt-1 text-sm leading-6 text-slate-600">سجّل الدخول إلى حساب Meta التجاري، اختر حساب WhatsApp ورقمك، ثم أكمل التحقق داخل نافذة Meta. لا تشارك كلمة مرورك أو رمز التحقق مع أي شخص.</p></div></div>
    <div className="mt-4"><label className="mb-1.5 block text-xs font-bold text-slate-700">رمز PIN لتأكيد التسجيل بخطوتين (6 أرقام)</label><input dir="ltr" inputMode="numeric" maxLength={6} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,"").slice(0,6))} className="field max-w-xs" placeholder="••••••"/></div>
    <button type="button" onClick={()=>void launch()} disabled={busy||!sdkReady||!appId||!configId} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1877F2] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#166FE5] disabled:cursor-not-allowed disabled:opacity-50">
      {busy?<Loader2 size={17} className="animate-spin"/>:<ShieldCheck size={17}/>} {busy?"جارٍ إكمال الربط…":"ربط واتساب عبر Meta"}
    </button>
    {(!appId||!configId)&&<p className="mt-2 text-xs leading-5 text-amber-800">يحتاج تفعيل هذا الزر إلى إعداد VITE_META_APP_ID وVITE_META_EMBEDDED_SIGNUP_CONFIG_ID في بيئة واجهة Sello.</p>}
    {appId&&configId&&!sdkReady&&<p className="mt-2 text-xs text-slate-500">جارٍ تحميل أدوات تسجيل الدخول الآمن من Meta…</p>}
    {notice&&<p className="mt-3 flex items-start gap-2 text-xs leading-5 text-emerald-800"><CheckCircle2 size={15} className="mt-0.5 shrink-0"/>{notice}</p>}
    {error&&<p className="mt-3 flex items-start gap-2 text-xs leading-5 text-rose-700"><AlertCircle size={15} className="mt-0.5 shrink-0"/>{error}</p>}
    <p className="mt-3 text-[11px] leading-5 text-slate-500">بعد موافقتك، تحفظ Sello رمز الوصول في مخزن خاص بالخادم، وتسجل الرقم وتربط إشعارات Webhook تلقائياً.</p>
  </div>;
}
