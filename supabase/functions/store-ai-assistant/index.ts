import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";

const cors = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods":"POST, OPTIONS" };
const json = (body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const money=(n:number)=>Math.round(n*100)/100;
Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
  if(req.method!=="POST") return json({error:"Method not allowed"},405);
  const url=Deno.env.get("SUPABASE_URL")||"";
  const anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
  const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
  const gemini=Deno.env.get("GEMINI_API_KEY")||Deno.env.get("GOOGLE_GEMINI_API_KEY")||"";
  if(!url||!anon||!service||!gemini) return json({error:"خدمة مساعد المتجر غير مكتملة الإعداد على الخادم."},503);
  const authHeader=req.headers.get("Authorization")||"";
  if(!authHeader.startsWith("Bearer ")) return json({error:"يلزم تسجيل الدخول."},401);
  const auth=createClient(url,anon,{global:{headers:{Authorization:authHeader}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:authData,error:authError}=await auth.auth.getUser();
  if(authError||!authData.user) return json({error:"جلسة الدخول غير صالحة."},401);
  const body=await req.json().catch(()=>({}));
  const tenantId=String(body.tenant_id||"");
  const question=String(body.message||"").trim().slice(0,5000);
  if(!tenantId||!question) return json({error:"حدد مساحة العمل واكتب سؤالك."},400);
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:member,error:memberError}=await admin.from("tenant_members").select("role").eq("tenant_id",tenantId).eq("user_id",authData.user.id).maybeSingle();
  if(memberError||!member||!["owner","admin","manager"].includes(member.role)) return json({error:"لا تملك صلاحية استخدام مساعد بيانات المتجر."},403);
  const {data:tenant,error:tenantError}=await admin.from("tenants").select("id,name,currency_code").eq("id",tenantId).maybeSingle();
  if(tenantError||!tenant) return json({error:"مساحة العمل غير موجودة."},404);
  const {data:connections,error:connectionError}=await admin.from("store_connections").select("id,provider,store_name,connection_status,last_sync_at").eq("tenant_id",tenantId).eq("connection_status","connected");
  if(connectionError) return json({error:"تعذر قراءة اتصالات المتجر."},500);
  if(!connections?.length) return json({error:"لم تربط متجراً بعد. افتح «المتاجر والتكاملات» واربط متجرك ثم نفّذ المزامنة."},409);
  const now=new Date();
  const from=body.from?new Date(String(body.from).length===10?String(body.from)+"T00:00:00.000Z":String(body.from)):new Date(now.getTime()-30*24*60*60*1000);
  const to=body.to?new Date(String(body.to).length===10?String(body.to)+"T23:59:59.999Z":String(body.to)):now;
  if(Number.isNaN(from.getTime())||Number.isNaN(to.getTime())||from>to) return json({error:"الفترة الزمنية غير صحيحة."},400);
  const fromIso=from.toISOString(),toIso=to.toISOString();
  const connectionIds=connections.map((c:any)=>c.id);
  const [productResult,orderResult,customerResult]=await Promise.all([
    admin.from("store_products").select("id,name,sku,price,currency_code,quantity_available,is_active,product_type").eq("tenant_id",tenantId).in("connection_id",connectionIds).limit(5000),
    admin.from("store_orders").select("external_id,order_number,status,payment_status,fulfillment_status,currency_code,grand_total,items,placed_at").eq("tenant_id",tenantId).in("connection_id",connectionIds).gte("placed_at",fromIso).lte("placed_at",toIso).order("placed_at",{ascending:false}).limit(10000),
    admin.from("store_customers").select("id",{count:"exact",head:true}).eq("tenant_id",tenantId).in("connection_id",connectionIds),
  ]);
  if(productResult.error||orderResult.error||customerResult.error) return json({error:"تعذر قراءة بيانات المتجر المتزامنة."},500);
  const products=productResult.data||[],orders=orderResult.data||[];
  const totalRevenue=money(orders.reduce((s:number,o:any)=>s+Number(o.grand_total||0),0));
  const paidOrders=orders.filter((o:any)=>/paid|مدفوع/i.test(String(o.payment_status||"")));
  const paidRevenue=money(paidOrders.reduce((s:number,o:any)=>s+Number(o.grand_total||0),0));
  const canceled=orders.filter((o:any)=>/cancel|مرفوض|ملغي/i.test(String(o.status||""))).length;
  const lowStock=products.filter((p:any)=>p.quantity_available!==null&&Number(p.quantity_available)<=5&&Number(p.quantity_available)>0);
  const outOfStock=products.filter((p:any)=>p.quantity_available!==null&&Number(p.quantity_available)<=0);
  const itemMap=new Map<string,{name:string;quantity:number;revenue:number}>();
  for(const order of orders) for(const item of Array.isArray(order.items)?order.items:[]){
    const name=String(item.name||item.product_name||"عنصر غير مسمى");
    const qty=Number(item.quantity||1);
    const line=item.total!=null?Number(item.total?.amount??item.total):Number(item.price?.amount??item.price??0)*qty;
    const prev=itemMap.get(name)||{name,quantity:0,revenue:0};
    prev.quantity+=Number.isFinite(qty)?qty:0;prev.revenue+=Number.isFinite(line)?line:0;itemMap.set(name,prev);
  }
  const summary={
    range:{from:fromIso,to:toIso},currency:tenant.currency_code||"SAR",
    stores:connections.map((c:any)=>({provider:c.provider,name:c.store_name,last_sync_at:c.last_sync_at})),
    products:{count:products.length,low_stock:lowStock.length,out_of_stock:outOfStock.length,low_stock_items:lowStock.slice(0,20).map((p:any)=>({name:p.name,sku:p.sku,available:p.quantity_available}))},
    orders:{count:orders.length,revenue:totalRevenue,paid_count:paidOrders.length,paid_revenue:paidRevenue,canceled_count:canceled,average_order_value:orders.length?money(totalRevenue/orders.length):0},
    customers:{count:customerResult.count||0},
    top_selling_items:[...itemMap.values()].sort((a,b)=>b.quantity-a.quantity).slice(0,10).map(x=>({...x,revenue:money(x.revenue)})),
    recent_orders:orders.slice(0,10).map((o:any)=>({order_number:o.order_number,status:o.status,payment_status:o.payment_status,total:o.grand_total,currency:o.currency_code,date:o.placed_at})),
    data_limits:{products_capped:products.length===5000,orders_capped:orders.length===10000},
  };
  const system=[
    "أنت مساعد أعمال ذكي لصاحب متجر داخل منصة Sello. تجيب بالعربية الواضحة، وتفهم المبيعات والمخزون والطلبات والعملاء.",
    "اعتمد حصراً على ملخص بيانات المتجر المرفق. لا تخترع أرقاماً أو تفاصيل. إذا كانت البيانات غير كافية فقل ذلك بوضوح.",
    "الفترة الزمنية المحددة في البيانات هي أساس الأرقام. ميّز بين إجمالي قيمة الطلبات وإيرادات الطلبات المدفوعة.",
    "لا تكشف رموز الربط أو الأسرار. لا تعرض بيانات شخصية للعملاء؛ الملخص لا يحتوي على أرقام هواتف أو بريد.",
    "قدّم جواباً مباشراً، ثم توصية عملية واحدة أو اثنتين عندما يكون ذلك مفيداً. وضّح حدود البيانات إن ظهر أنها وصلت إلى حد أقصى للاسترجاع."
  ].join("\n\n");
  const model=Deno.env.get("GEMINI_MODEL")||"gemini-2.5-flash";
  const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent?key="+encodeURIComponent(gemini),{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:[{role:"user",parts:[{text:"بيانات المتجر الفعلية:\n"+JSON.stringify(summary).slice(0,45000)+"\n\nسؤال التاجر:\n"+question}]}],generationConfig:{temperature:0.2,maxOutputTokens:1200}})
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok) return json({error:result?.error?.message||"تعذر توليد إجابة المساعد."},502);
  const answer=String(result?.candidates?.[0]?.content?.parts?.map((p:any)=>p.text||"").join("")||"").trim();
  if(!answer) return json({error:"لم يرجع المساعد إجابة. حاول مرة أخرى."},502);
  return json({reply:answer,summary,range:{from:fromIso,to:toIso}});
});
