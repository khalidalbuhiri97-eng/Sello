import { useEffect, useMemo, useState } from "react";
import { Building2, Bot, CheckCircle2, ImagePlus, Loader2, Palette, Save, Sparkles, Upload, WandSparkles } from "lucide-react";

type Props = {
  supabase: any;
  tenantId: string;
  tenantName: string;
  tenantRole: string | null;
};

type BrandProfile = {
  assistant_name: string;
  welcome_message: string;
  brand_primary_color: string;
  brand_background_color: string;
  brand_logo_url: string | null;
  assistant_avatar_url: string | null;
  brand_voice_instructions: string;
  brand_icon: string;
};

const DEFAULTS: BrandProfile = {
  assistant_name: "",
  welcome_message: "",
  brand_primary_color: "#087F5B",
  brand_background_color: "#F3F7F5",
  brand_logo_url: null,
  assistant_avatar_url: null,
  brand_voice_instructions: "",
  brand_icon: "sparkles",
};

const ICONS = [
  { value: "sparkles", label: "نجوم" },
  { value: "building", label: "مبنى" },
  { value: "shopping", label: "متجر" },
  { value: "handshake", label: "شراكة" },
  { value: "heart", label: "قلب" },
];

function initials(value: string) {
  return value.trim().split(/\\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "S";
}
function escapeXml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

export function CompanyIdentityPanel({ supabase, tenantId, tenantName, tenantRole }: Props) {
  const [profile, setProfile] = useState<BrandProfile>(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const canEdit = tenantRole === "owner" || tenantRole === "admin";

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      const { data, error: loadError } = await supabase.from("tenants")
        .select("assistant_name,welcome_message,brand_primary_color,brand_background_color,brand_logo_url,assistant_avatar_url,brand_voice_instructions,brand_icon")
        .eq("id", tenantId).single();
      if (!alive) return;
      if (loadError) setError(loadError.message);
      else setProfile({
        ...DEFAULTS,
        assistant_name: data?.assistant_name || tenantName,
        welcome_message: data?.welcome_message || "",
        brand_primary_color: data?.brand_primary_color || DEFAULTS.brand_primary_color,
        brand_background_color: data?.brand_background_color || DEFAULTS.brand_background_color,
        brand_logo_url: data?.brand_logo_url || null,
        assistant_avatar_url: data?.assistant_avatar_url || null,
        brand_voice_instructions: data?.brand_voice_instructions || "",
        brand_icon: data?.brand_icon || DEFAULTS.brand_icon,
      });
      setLoading(false);
    })();
    return () => { alive = false; };
  }, [supabase, tenantId, tenantName]);

  const uploadImage = async (file: File) => {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      throw new Error("اختر صورة PNG أو JPG أو WebP.");
    }
    if (file.size > 2 * 1024 * 1024) throw new Error("حجم الصورة يجب ألا يتجاوز 2 ميجابايت.");
    const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = tenantId + "/brand/" + crypto.randomUUID() + "." + extension;
    const { error: uploadError } = await supabase.storage.from("tenant-logos").upload(path, file, {
      contentType: file.type, cacheControl: "3600", upsert: false,
    });
    if (uploadError) throw uploadError;
    const { data } = supabase.storage.from("tenant-logos").getPublicUrl(path);
    return data.publicUrl as string;
  };

  const handleFile = async (file: File | undefined, target: "brand_logo_url" | "assistant_avatar_url") => {
    if (!file || !canEdit) return;
    setUploading(true); setError(""); setNotice("");
    try {
      const url = await uploadImage(file);
      setProfile((current) => ({ ...current, [target]: url }));
      setNotice(target === "brand_logo_url" ? "تم رفع شعار الشركة. احفظ التغييرات لاعتماده." : "تم رفع صورة المساعد. احفظ التغييرات لاعتمادها.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر رفع الصورة.");
    } finally { setUploading(false); }
  };

  const createLogo = async () => {
    if (!canEdit) return;
    setUploading(true); setError(""); setNotice("");
    try {
      const title = escapeXml(initials(tenantName || profile.assistant_name));
      const color = profile.brand_primary_color;
      const background = profile.brand_background_color;
      const symbol = escapeXml(profile.brand_icon);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity=".72"/></linearGradient></defs><rect width="512" height="512" rx="116" fill="${background}"/><rect x="44" y="44" width="424" height="424" rx="100" fill="url(#g)"/><circle cx="256" cy="208" r="104" fill="#fff" fill-opacity=".14"/><text x="256" y="240" text-anchor="middle" font-family="Arial,sans-serif" font-size="124" font-weight="700" fill="#fff">${title}</text><text x="256" y="382" text-anchor="middle" font-family="Arial,sans-serif" font-size="25" font-weight="600" fill="#fff" opacity=".9">${symbol.toUpperCase()}</text></svg>`;
      const svgBlob = new Blob([svg], { type: "image/svg+xml" });
      const image = await createImageBitmap(svgBlob);
      const canvas = document.createElement("canvas");
      canvas.width = 512; canvas.height = 512;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("تعذر تجهيز صورة الشعار.");
      context.drawImage(image, 0, 0, 512, 512);
      image.close();
      const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("تعذر إنشاء ملف PNG.")), "image/png"));
      const file = new File([png], "company-logo.png", { type: "image/png" });
      const url = await uploadImage(file);
      setProfile((current) => ({ ...current, brand_logo_url: url, assistant_avatar_url: current.assistant_avatar_url || url }));
      setNotice("تم إنشاء أيقونة أولية من ألوان وهوية شركتك. يمكنك تغييرها أو رفع شعارك الخاص.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر إنشاء الأيقونة.");
    } finally { setUploading(false); }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canEdit) return;
    setSaving(true); setError(""); setNotice("");
    const payload = {
      assistant_name: profile.assistant_name.trim() || tenantName,
      welcome_message: profile.welcome_message.trim() || null,
      brand_primary_color: profile.brand_primary_color,
      brand_background_color: profile.brand_background_color,
      brand_logo_url: profile.brand_logo_url,
      assistant_avatar_url: profile.assistant_avatar_url,
      brand_voice_instructions: profile.brand_voice_instructions.trim() || null,
      brand_icon: profile.brand_icon,
    };
    try {
      const { error: saveError } = await supabase.from("tenants").update(payload).eq("id", tenantId);
      if (saveError) throw saveError;
      // Keep the already-configured central Telegram channel in sync with this tenant's brand.
      const { data: telegramChannel, error: channelLookupError } = await supabase.from("tenant_channels")
        .select("id").eq("tenant_id", tenantId).eq("platform", "telegram").maybeSingle();
      if (channelLookupError) throw channelLookupError;
      if (telegramChannel?.id) {
        const { error: syncError } = await supabase.rpc("upsert_tenant_telegram_channel", {
          p_tenant_id: tenantId,
          p_display_name: payload.assistant_name,
          p_welcome_message: payload.welcome_message,
          p_avatar_url: payload.brand_logo_url || payload.assistant_avatar_url,
        });
        if (syncError) setNotice("تم حفظ الهوية. تعذر مزامنتها مع Telegram تلقائياً؛ يمكنك حفظها من إعدادات القناة أيضاً.");
        else setNotice("تم حفظ هوية شركتك ومزامنتها مع قناة Telegram.");
      } else {
        setNotice("تم حفظ هوية شركتك بنجاح.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر حفظ هوية الشركة.");
    } finally { setSaving(false); }
  };

  const previewName = profile.assistant_name || tenantName;
  const previewLogo = profile.brand_logo_url || profile.assistant_avatar_url;
  const previewStyle = useMemo(() => ({
    backgroundColor: profile.brand_background_color,
    borderColor: profile.brand_primary_color + "33",
  }), [profile.brand_background_color, profile.brand_primary_color]);

  if (loading) return <section className="panel grid min-h-48 place-items-center"><Loader2 className="animate-spin text-emerald-700" size={26}/></section>;

  return <section className="panel xl:col-span-2 overflow-hidden">
    <div className="panel-head">
      <div><div className="flex items-center gap-2"><Palette className="text-emerald-700" size={18}/><h3 className="font-bold">هوية شركتي</h3></div><p className="text-xs text-slate-400 mt-1">خصص شكل المساعد وطريقة حديثه ليعكس شخصية شركتك في قنوات التواصل.</p></div>
      <span className="pill">هوية مستقلة</span>
    </div>
    <form onSubmit={save} className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label">اسم المساعد</label><input className="field mt-1" maxLength={80} disabled={!canEdit} value={profile.assistant_name} onChange={(e) => setProfile({ ...profile, assistant_name: e.target.value })} placeholder="مثال: سارة من فريق الشركة"/></div>
          <div><label className="label">رمز الهوية</label><select className="field mt-1" disabled={!canEdit} value={profile.brand_icon} onChange={(e) => setProfile({ ...profile, brand_icon: e.target.value })}>{ICONS.map((icon) => <option key={icon.value} value={icon.value}>{icon.label}</option>)}</select></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label">اللون الأساسي</label><div className="mt-1 flex items-center gap-2 rounded-xl border border-slate-200 p-2"><input aria-label="اللون الأساسي" type="color" disabled={!canEdit} value={profile.brand_primary_color} onChange={(e) => setProfile({ ...profile, brand_primary_color: e.target.value })} className="h-9 w-12 cursor-pointer border-0 bg-transparent"/><code dir="ltr" className="text-sm">{profile.brand_primary_color}</code></div></div>
          <div><label className="label">لون الخلفية</label><div className="mt-1 flex items-center gap-2 rounded-xl border border-slate-200 p-2"><input aria-label="لون الخلفية" type="color" disabled={!canEdit} value={profile.brand_background_color} onChange={(e) => setProfile({ ...profile, brand_background_color: e.target.value })} className="h-9 w-12 cursor-pointer border-0 bg-transparent"/><code dir="ltr" className="text-sm">{profile.brand_background_color}</code></div></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label">شعار الشركة</label><label className="mt-1 flex min-h-24 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 p-3 hover:border-emerald-400"><span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-100">{profile.brand_logo_url ? <img src={profile.brand_logo_url} alt="شعار الشركة" className="h-full w-full object-contain"/> : <ImagePlus className="text-slate-400"/>}</span><span className="text-sm font-semibold">{uploading ? "جارٍ الرفع…" : "رفع شعار أو صورة"}</span><input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" disabled={!canEdit || uploading} onChange={(e) => { void handleFile(e.target.files?.[0], "brand_logo_url"); e.currentTarget.value = ""; }}/></label><button type="button" disabled={!canEdit || uploading} onClick={() => void createLogo()} className="mt-2 inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 disabled:opacity-50"><WandSparkles size={14}/>إنشاء أيقونة من ألوان الشركة</button></div>
          <div><label className="label">صورة المساعد</label><label className="mt-1 flex min-h-24 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 p-3 hover:border-emerald-400"><span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-100">{profile.assistant_avatar_url ? <img src={profile.assistant_avatar_url} alt="صورة المساعد" className="h-full w-full object-cover"/> : <Bot className="text-slate-400"/>}</span><span className="text-sm font-semibold">رفع صورة المساعد</span><input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" disabled={!canEdit || uploading} onChange={(e) => { void handleFile(e.target.files?.[0], "assistant_avatar_url"); e.currentTarget.value = ""; }}/></label></div>
        </div>
        <div><label className="label">رسالة الترحيب</label><textarea className="field mt-1 min-h-24" maxLength={1200} disabled={!canEdit} value={profile.welcome_message} onChange={(e) => setProfile({ ...profile, welcome_message: e.target.value })} placeholder="يا هلا فيك! يسعدنا وجودك معنا، كيف نقدر نساعدك اليوم؟"/></div>
        <div><label className="label">تعليمات أسلوب المحادثة</label><textarea className="field mt-1 min-h-28" maxLength={4000} disabled={!canEdit} value={profile.brand_voice_instructions} onChange={(e) => setProfile({ ...profile, brand_voice_instructions: e.target.value })} placeholder="مثال: تحدث بود ودفء، افهم شعور العميل، اسأل سؤالاً واحداً يساعده على الوصول للخيار المناسب، ولا تضغط عليه للشراء."/></div>
        {!canEdit && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">يمكنك معاينة الهوية، لكن تعديلها متاح لمالك الشركة أو المدير فقط.</p>}
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        {notice && <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"><CheckCircle2 size={16}/>{notice}</p>}
        {canEdit && <button disabled={saving || uploading} className="btn-primary w-full sm:w-auto">{saving ? <Loader2 className="animate-spin" size={17}/> : <Save size={17}/>}حفظ هوية الشركة</button>}
      </div>
      <aside className="space-y-3">
        <div className="text-sm font-bold text-slate-800">معاينة مباشرة</div>
        <div className="rounded-2xl border p-4" style={previewStyle}>
          <div className="flex items-center gap-3 rounded-xl bg-white p-3 shadow-sm">
            <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full text-white" style={{ backgroundColor: profile.brand_primary_color }}>{previewLogo ? <img src={previewLogo} alt="" className="h-full w-full object-cover"/> : <Sparkles size={20}/>}</div>
            <div className="min-w-0"><div className="truncate text-sm font-bold text-slate-900">{previewName}</div><div className="text-xs text-emerald-700">مساعد الشركة</div></div>
            <span className="mr-auto h-2 w-2 rounded-full bg-emerald-500"/>
          </div>
          <div className="mt-4 max-w-[92%] rounded-2xl rounded-tr-sm bg-white p-3 text-sm leading-6 text-slate-700 shadow-sm">{profile.welcome_message || "يا هلا فيك! 🌷 يسعدنا وجودك معنا. كيف نقدر نساعدك اليوم؟"}</div>
          <div className="mt-3 flex justify-end"><span className="rounded-2xl px-3 py-2 text-xs font-semibold text-white" style={{ backgroundColor: profile.brand_primary_color }}>أهلاً، أريد معرفة المزيد</span></div>
        </div>
        <p className="text-xs leading-5 text-slate-500">المعاينة تتحدث فورياً. لا يتم اعتماد التغييرات في قنوات التواصل إلا بعد الضغط على حفظ.</p>
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs leading-5 text-slate-500"><Building2 size={15} className="mb-2 text-emerald-700"/>هوية كل شركة محفوظة بمعرّفها المستقل، ولا يمكن للشركات الأخرى قراءة إعداداتها أو تعديلها.</div>
      </aside>
    </form>
  </section>;
}

export default CompanyIdentityPanel;
