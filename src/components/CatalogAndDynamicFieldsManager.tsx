import React,{useEffect,useState} from "react";
import {Plus,Save,BookOpen,Boxes,Trash2,AlertCircle,CheckCircle2,FileText,Upload} from "lucide-react";
export function CatalogAndDynamicFieldsManager({supabase,tenantId,currencyCode="USD"}:{supabase:any;tenantId:string;currencyCode?:string}){
 const [items,setItems]=useState<any[]>([]),[fields,setFields]=useState<any[]>([]),[docs,setDocs]=useState<any[]>([]);
 const [form,setForm]=useState({name:"",sku:"",category:"",description:"",item_type:"product",unit_price:"0",keywords:""});
 const [values,setValues]=useState<Record<string,any>>({});const [editingId,setEditingId]=useState<string|null>(null);const [trainingFile,setTrainingFile]=useState<File|null>(null);const [productPdf,setProductPdf]=useState<File|null>(null);
 const [field,setField]=useState({field_label:"",field_key:"",field_purpose:"",field_type:"text",applies_to:"catalog"});
 const [doc,setDoc]=useState({title:"",document_type:"text",content:""});
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
 const load=async()=>{
  const [a,b,c]=await Promise.all([
   supabase.from("catalog_items").select("*").eq("tenant_id",tenantId).order("created_at",{ascending:false}),
   supabase.from("tenant_custom_field_definitions").select("*").eq("tenant_id",tenantId).eq("is_active",true).order("created_at"),
   supabase.from("tenant_training_docs").select("id,title,document_type,created_at,storage_path,mime_type,file_name,extraction_status,metadata").eq("tenant_id",tenantId).eq("is_active",true).order("created_at",{ascending:false})
  ]);
  if(a.error||b.error||c.error)setError(a.error?.message||b.error?.message||c.error?.message||"تعذر تحميل البيانات");
  setItems(a.data||[]);setFields(b.data||[]);setDocs(c.data||[]);
  // Automatically index already-uploaded PDFs once, including legacy catalog attachments.
  const pendingCatalog=(a.data||[]).filter((item:any)=>item.metadata?.product_pdf_path&&!item.metadata?.pdf_extracted_at&&!["processing","failed"].includes(item.metadata?.pdf_extraction_status||"")).slice(0,3);
  const pendingDocs=(c.data||[]).filter((doc:any)=>doc.storage_path&&(doc.mime_type==="application/pdf"||/\\.pdf$/i.test(doc.file_name||doc.metadata?.file_name||""))&&doc.extraction_status!=="completed"&&doc.extraction_status!=="processing"&&doc.extraction_status!=="failed").slice(0,3);
  for(const item of pendingCatalog)void supabase.functions.invoke("process-tenant-document",{body:{tenant_id:tenantId,resource_type:"catalog_item",resource_id:item.id,storage_path:item.metadata.product_pdf_path,file_name:item.metadata.product_pdf_name||item.name+".pdf",mime_type:"application/pdf"}});
  for(const doc of pendingDocs)void supabase.functions.invoke("process-tenant-document",{body:{tenant_id:tenantId,resource_type:"training_doc",resource_id:doc.id,storage_path:doc.storage_path,file_name:doc.file_name||doc.metadata?.file_name||doc.title+".pdf",mime_type:"application/pdf"}});
 };
 useEffect(()=>{void load();},[tenantId]);
 const addField=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError("");setNotice("");
  const key=field.field_key.trim()||field.field_label.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu,"_").replace(/^_|_$/g,"");
  const {error}=await supabase.from("tenant_custom_field_definitions").insert({...field,field_key:key,tenant_id:tenantId});
  if(error)setError(error.message);else{setNotice("تم إنشاء الحقل الديناميكي وتفعيله فوراً.");setField({field_label:"",field_key:"",field_purpose:"",field_type:"text",applies_to:"catalog"});await load();}
  setBusy(false);
 };
 const saveItem=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError("");setNotice("");
  const attrs:Record<string,any>={};
  for(const f of fields.filter(x=>x.applies_to==="catalog"||x.applies_to==="both")){
   const v=values[f.field_key];if(v!==undefined&&v!=="")attrs[f.field_key]=f.field_type==="number"?Number(v):f.field_type==="boolean"?Boolean(v):f.field_type==="list"?String(v).split(",").map((x:string)=>x.trim()).filter(Boolean):v;
  }
  if(productPdf&&(productPdf.type!=="application/pdf"||productPdf.size>20*1024*1024)){setError("ارفع ملف PDF فقط وبحجم لا يتجاوز 20 ميجابايت.");setBusy(false);return;}
  const itemId=editingId||crypto.randomUUID();
  let metadata:Record<string,any>={};
  if(editingId){const existing=items.find(x=>x.id===editingId);metadata={...(existing?.metadata||{})};}
  let uploadedProductPdfPath:string|null=null;
  if(productPdf){
   const path=tenantId+"/catalog/"+itemId+"/"+crypto.randomUUID()+".pdf";
   const uploaded=await supabase.storage.from("sello-training").upload(path,productPdf,{contentType:"application/pdf",upsert:false});
   if(uploaded.error){setError("تعذر رفع ملف PDF: "+uploaded.error.message);setBusy(false);return;}
   uploadedProductPdfPath=path;
   metadata={...metadata,product_pdf_path:path,product_pdf_name:productPdf.name,product_pdf_mime:"application/pdf",pdf_extraction_status:"processing"};
  }
  const payload={id:itemId,tenant_id:tenantId,name:form.name,sku:form.sku||null,category:form.category,description:form.description,item_type:form.item_type,unit:"unit",unit_price:Number(form.unit_price),currency_code:currencyCode,is_available:true,keywords:form.keywords.split(",").map(x=>x.trim()).filter(Boolean),custom_attributes:attrs,metadata};
  const result=editingId?await supabase.from("catalog_items").update({...payload,id:undefined,tenant_id:undefined}).eq("id",editingId).eq("tenant_id",tenantId):await supabase.from("catalog_items").insert(payload);const error=result.error;
  if(error)setError(error.message);else{
   if(uploadedProductPdfPath){
    const processed=await supabase.functions.invoke("process-tenant-document",{body:{tenant_id:tenantId,resource_type:"catalog_item",resource_id:itemId,storage_path:uploadedProductPdfPath,file_name:productPdf?.name||"service.pdf",mime_type:"application/pdf"}});
    if(processed.error)setNotice("تم حفظ العنصر ورفع PDF، لكن تعذر استخراج محتواه تلقائياً: "+processed.error.message);
    else setNotice("تم حفظ العنصر واستخراج محتوى PDF وربطه بالمساعد الذكي.");
   }else setNotice("تم حفظ العنصر مع الحقول الإضافية.");
   setForm({name:"",sku:"",category:"",description:"",item_type:"product",unit_price:"0",keywords:""});setValues({});setProductPdf(null);setEditingId(null);await load();
  }
  setBusy(false);
 };
 const saveDoc=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError("");let storage_path:string|null=null;let content=doc.content;let document_type=doc.document_type;
  if(trainingFile){document_type="file";const safeName=trainingFile.name.replace(/[^a-zA-Z0-9._-]/g,"_");storage_path=tenantId+"/"+crypto.randomUUID()+"-"+safeName;const upload=await supabase.storage.from("sello-training").upload(storage_path,trainingFile,{contentType:trainingFile.type||"application/octet-stream",upsert:false});if(upload.error){setError(upload.error.message);setBusy(false);return;}if(trainingFile.type.startsWith("text/")||/\.(txt|md|csv)$/i.test(trainingFile.name)){content=await trainingFile.text();}}
  const inserted=await supabase.from("tenant_training_docs").insert({title:doc.title,document_type,content,storage_path,metadata:trainingFile?{file_name:trainingFile.name,mime_type:trainingFile.type||"application/pdf",size:trainingFile.size}: {},tenant_id:tenantId,file_name:trainingFile?.name||null,mime_type:trainingFile?.type||null,file_size_bytes:trainingFile?.size||null,extraction_status:storage_path&&/\.pdf$/i.test(trainingFile?.name||"")?"processing":"not_applicable",created_by:(await supabase.auth.getUser()).data.user?.id}).select("id").single();
  if(inserted.error)setError(inserted.error.message);else{
   if(storage_path&&(trainingFile?.type==="application/pdf"||/\.pdf$/i.test(trainingFile?.name||""))){
    const processed=await supabase.functions.invoke("process-tenant-document",{body:{tenant_id:tenantId,resource_type:"training_doc",resource_id:inserted.data.id,storage_path,file_name:trainingFile?.name||"document.pdf",mime_type:trainingFile?.type||"application/pdf"}});
    setNotice(processed.error?"تم حفظ الملف، لكن تعذر استخراج النص: "+processed.error.message:"تم حفظ الملف واستخراج محتواه وربطه بتدريب المساعد.");
   }else setNotice("تم حفظ المستند في قاعدة معرفة الشركة.");
   setDoc({title:"",document_type:"text",content:""});setTrainingFile(null);await load();
  }setBusy(false);
 };
 return <div className="space-y-5" dir="rtl">
  <section className="panel"><div className="panel-head"><div><h2 className="font-black flex items-center gap-2"><Boxes size={18}/>المنتجات والخدمات والحقول المخصصة</h2><p className="text-xs text-slate-400 mt-1">كل قيمة تحفظ ضمن tenant_id الخاص بشركتك.</p></div></div>
   <form onSubmit={saveItem} className="p-5 grid sm:grid-cols-2 gap-3">
    <div><label className="label">اسم المنتج / الخدمة</label><input required className="field mt-1" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></div>
    <div><label className="label">رمز SKU</label><input className="field mt-1" value={form.sku} onChange={e=>setForm({...form,sku:e.target.value})}/></div>
    <div><label className="label">الفئة</label><input className="field mt-1" value={form.category} onChange={e=>setForm({...form,category:e.target.value})}/></div>
    <div><label className="label">النوع</label><select className="field mt-1" value={form.item_type} onChange={e=>setForm({...form,item_type:e.target.value})}><option value="product">منتج</option><option value="service">خدمة</option></select></div>
    <div><label className="label">السعر ({currencyCode})</label><input required type="number" min="0" step="0.01" className="field mt-1" value={form.unit_price} onChange={e=>setForm({...form,unit_price:e.target.value})}/></div>
    <div><label className="label">كلمات مفتاحية (بفواصل)</label><input className="field mt-1" value={form.keywords} onChange={e=>setForm({...form,keywords:e.target.value})}/></div>
    <div className="sm:col-span-2"><label className="label">الوصف التفصيلي</label><textarea className="field mt-1 min-h-20" value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></div>
    <div className="sm:col-span-2 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 p-3"><label className="label flex items-center gap-2"><FileText size={16}/>ملف PDF للمنتج أو الخدمة (قائمة أسعار، كتالوج، تفاصيل)</label><input type="file" accept="application/pdf,.pdf" className="field mt-2" onChange={e=>setProductPdf(e.target.files?.[0]||null)}/><p className="mt-1 text-xs text-slate-500">{productPdf?("الملف المحدد: "+productPdf.name):"اختياري · PDF فقط · حتى 20 ميجابايت · يرسله البوت عند طلب العميل للمعلومة المرتبطة"}</p>{editingId&&items.find(x=>x.id===editingId)?.metadata?.product_pdf_path&&<p className="mt-1 text-xs text-emerald-700">يوجد ملف PDF محفوظ لهذا العنصر؛ ارفع ملفاً جديداً لاستبداله.</p>}</div>
    {fields.filter(f=>f.applies_to==="catalog"||f.applies_to==="both").map(f=><div key={f.id}><label className="label">{f.field_label}</label><p className="text-[11px] text-slate-400 mb-1">{f.field_purpose}</p>{f.field_type==="boolean"?<select className="field" value={values[f.field_key]===true?"true":values[f.field_key]===false?"false":""} onChange={e=>setValues({...values,[f.field_key]:e.target.value==="true"})}><option value="">غير محدد</option><option value="true">نعم</option><option value="false">لا</option></select>:<input className="field" type={f.field_type==="number"?"number":"text"} value={values[f.field_key]??""} onChange={e=>setValues({...values,[f.field_key]:e.target.value})} placeholder={f.field_type==="list"?"أدخل القيم مفصولة بفواصل":""}/>}</div>)}
    <button disabled={busy} className="btn-primary sm:col-span-2"><Plus size={17}/>{editingId?"حفظ تعديلات المنتج":"إضافة المنتج إلى الكتالوج"}</button>{editingId&&<button type="button" className="btn-secondary sm:col-span-2" onClick={()=>{setEditingId(null);setForm({name:"",sku:"",category:"",description:"",item_type:"product",unit_price:"0",keywords:""});setValues({});setProductPdf(null);}}>إلغاء التعديل</button>}
   </form>
   <div className="border-t border-slate-100 divide-y divide-slate-100">{items.map(i=><div key={i.id} className="p-4 flex flex-wrap items-center gap-3"><div className="flex-1 min-w-0"><div className="font-bold text-sm">{i.name}</div><div className="text-xs text-slate-400">{i.category||i.sku||i.description}</div><div className="text-[11px] text-slate-500 mt-1">{Object.keys(i.custom_attributes||{}).length} حقول مخصصة {i.metadata?.product_pdf_path?" · 📄 ملف PDF مرفق":""}</div></div><strong className="tabular-nums">{Number(i.unit_price).toFixed(2)} {i.currency_code}</strong><span className={i.is_available?"pill-green":"pill"}>{i.is_available?"متاح":"غير متاح"}</span>{i.metadata?.product_pdf_path&&<button type="button" className="text-sky-700 text-xs font-bold" onClick={async()=>{setBusy(true);setError("");const result=await supabase.functions.invoke("process-tenant-document",{body:{tenant_id:tenantId,resource_type:"catalog_item",resource_id:i.id,storage_path:i.metadata.product_pdf_path,file_name:i.metadata.product_pdf_name||i.name+".pdf",mime_type:"application/pdf"}});if(result.error)setError("تعذر تحليل الملف: "+result.error.message);else setNotice("تم تحليل PDF واستخراج الأسعار والتفاصيل والحقول المرتبطة بالخدمة.");setBusy(false);await load();}}>إعادة تحليل PDF</button>}<button type="button" className="text-emerald-700 text-xs font-bold" onClick={()=>{setEditingId(i.id);setForm({name:i.name,sku:i.sku||"",category:i.category||"",description:i.description||"",item_type:i.item_type,unit_price:String(i.unit_price),keywords:(i.keywords||[]).join(", ")});setValues(i.custom_attributes||{});setProductPdf(null);window.scrollTo({top:0,behavior:"smooth"});}}>تعديل</button></div>)}{!items.length&&<p className="empty">لا توجد عناصر كتالوج حتى الآن.</p>}</div>
  </section>
  <section className="panel"><div className="panel-head"><div><h3 className="font-bold">إضافة حقل جديد</h3><p className="text-xs text-slate-400 mt-1">يظهر في بيانات المنتجات والخدمات، ويمكن تعريف حقول إضافية يحتاجها فريق المبيعات عند تجهيز عروض الأسعار.</p></div><Plus size={18}/></div>
   <form onSubmit={addField} className="p-5 grid sm:grid-cols-2 gap-3">
    <div><label className="label">اسم الحقل</label><input required className="field mt-1" value={field.field_label} onChange={e=>setField({...field,field_label:e.target.value})} placeholder="مثلاً: مدة الضمان أو عدد المستفيدين أو مدة التنفيذ"/></div>
    <div><label className="label">المفتاح البرمجي (اختياري)</label><input className="field mt-1" dir="ltr" value={field.field_key} onChange={e=>setField({...field,field_key:e.target.value})} placeholder="warranty_period"/></div>
    <div className="sm:col-span-2"><label className="label">ماهية الحقل ودوره</label><textarea required className="field mt-1" value={field.field_purpose} onChange={e=>setField({...field,field_purpose:e.target.value})} placeholder="اشرح ما الذي يمثله هذا الحقل وكيف ينبغي للوكيل استخدامه."/></div>
    <div><label className="label">نوع البيانات</label><select className="field mt-1" value={field.field_type} onChange={e=>setField({...field,field_type:e.target.value})}><option value="text">نص</option><option value="number">رقم</option><option value="boolean">نعم / لا</option><option value="list">قائمة</option></select></div>
    <div><label className="label">ينطبق على</label><select className="field mt-1" value={field.applies_to} onChange={e=>setField({...field,applies_to:e.target.value})}><option value="catalog">المنتجات والخدمات</option><option value="quote">عروض الأسعار والطلبات</option><option value="lead">العملاء</option><option value="both">المنتجات والعملاء</option></select></div>
    <button disabled={busy} className="btn-primary sm:col-span-2"><Save size={16}/>حفظ الحقل فوراً</button>
   </form>
   <div className="px-5 pb-5 flex flex-wrap gap-2">{fields.map(f=><span key={f.id} className="pill">{f.field_label} · {f.field_type}</span>)}</div>
  </section>
  <section className="panel"><div className="panel-head"><div><h3 className="font-bold flex items-center gap-2"><BookOpen size={18}/>مستندات تدريب الشركة</h3><p className="text-xs text-slate-400 mt-1">سياسات، تعريفات، أسئلة شائعة ومعلومات المنتج.</p></div></div>
   <form onSubmit={saveDoc} className="p-5 space-y-3"><input required className="field" placeholder="عنوان المستند" value={doc.title} onChange={e=>setDoc({...doc,title:e.target.value})}/><select className="field" value={doc.document_type} onChange={e=>setDoc({...doc,document_type:e.target.value})}><option value="text">نص تدريبي</option><option value="faq">أسئلة شائعة</option><option value="policy">سياسة</option><option value="url">محتوى رابط</option></select><textarea className="field min-h-32" placeholder="الصق محتوى المستند أو التعريفات هنا..." value={doc.content} onChange={e=>setDoc({...doc,content:e.target.value})}/><div><label className="label">أو ارفع ملفاً تدريبياً (PDF / DOCX / TXT / CSV)</label><input type="file" accept=".pdf,.doc,.docx,.txt,.md,.csv" className="field mt-1" onChange={e=>setTrainingFile(e.target.files?.[0]||null)}/>{trainingFile&&<p className="text-xs text-slate-500 mt-1">{trainingFile.name}</p>}</div><button disabled={busy} className="btn-primary"><Plus size={16}/>حفظ المستند</button></form>
   <div className="divide-y divide-slate-100">{docs.map(d=><div key={d.id} className="p-4 text-sm flex justify-between"><span>{d.title}</span><span className="text-xs text-slate-400">{d.document_type}</span></div>)}</div>
  </section>
  {notice&&<div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm flex gap-2"><CheckCircle2 size={16}/>{notice}</div>}
  {error&&<div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm flex gap-2"><AlertCircle size={16}/>{error}</div>}
 </div>;
}