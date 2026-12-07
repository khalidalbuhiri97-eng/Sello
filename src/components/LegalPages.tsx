import React from "react";
import { ArrowLeft, ShieldCheck, FileText, Trash2, Mail, LockKeyhole } from "lucide-react";

export type LegalPageKey = "privacy" | "terms" | "data-deletion";

const pageMeta: Record<LegalPageKey,{title:string;description:string}> = {
 privacy:{title:"سياسة الخصوصية",description:"كيف تجمع Sello المعلومات وتستخدمها وتحميها عند استخدام المنصة."},
 terms:{title:"شروط الخدمة",description:"الشروط الأساسية لاستخدام منصة Sello وخدماتها وتكاملاتها."},
 "data-deletion":{title:"حذف بيانات المستخدم",description:"طريقة تقديم طلب حذف بياناتك وما الذي يحدث بعد استلام الطلب."}
};

function PageShell({page,children,standalone=true}:{page:LegalPageKey;children:React.ReactNode;standalone?:boolean}){
 const meta=pageMeta[page];
 return <main dir="rtl" className={standalone?"min-h-screen bg-slate-50 text-slate-900":"w-full space-y-5"}>
  <header className="border-b border-slate-200 bg-white">
   <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-5">
    <a href="/" className="flex items-center gap-3 no-underline"><img src="/sello-logo.svg" alt="Sello" className="h-10 w-10 object-contain"/><span className="font-black text-xl text-slate-900">Sello</span></a>
    {standalone&&<a href="/" className="text-sm font-semibold text-emerald-700 hover:underline">العودة إلى المنصة <ArrowLeft size={15} className="inline"/></a>}
   </div>
  </header>
  <div className="mx-auto max-w-4xl px-5 py-8 sm:py-12">
   <div className="mb-7 flex items-start gap-4"><div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">{page==="privacy"?<ShieldCheck/>:page==="terms"?<FileText/>:<Trash2/>}</div><div><p className="text-xs font-bold text-emerald-700">SELLO · المعلومات القانونية</p><h1 className="mt-1 text-3xl font-black">{meta.title}</h1><p className="mt-2 text-sm leading-7 text-slate-500">{meta.description}</p><p className="mt-2 text-xs text-slate-400">آخر تحديث: 7 ديسمبر 2026</p></div></div>
   <article className="space-y-6 rounded-3xl border border-slate-200 bg-white p-5 text-sm leading-8 shadow-sm sm:p-8">{children}</article>
   <footer className="mt-7 flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-200 pt-5 text-xs text-slate-500"><a href="/privacy" className="hover:text-emerald-700">سياسة الخصوصية</a><a href="/terms" className="hover:text-emerald-700">شروط الخدمة</a><a href="/data-deletion" className="hover:text-emerald-700">حذف بيانات المستخدم</a></footer>
  </div>
 </main>;
}

const Section=({title,children}:{title:string;children:React.ReactNode})=><section><h2 className="mb-2 text-lg font-black text-slate-900">{title}</h2><div className="text-slate-600">{children}</div></section>;

export function LegalPage({page,standalone=true}:{page:LegalPageKey;standalone?:boolean}){
 if(page==="privacy")return <PageShell page={page} standalone={standalone}>
  <Section title="1. مقدمة">توضح هذه السياسة كيفية تعامل Sello مع المعلومات عند زيارة الموقع أو استخدام منصة Sello لإدارة محادثات العملاء وقنوات التواصل والكتالوج وعروض الأسعار والتكاملات مع الأنظمة الخارجية. باستخدامك للخدمة، فإنك تقر بأنك قرأت هذه السياسة.</Section>
  <Section title="2. المعلومات التي قد نعالجها">قد نعالج بيانات الحساب وملف الشركة مثل الاسم والبريد الإلكتروني وبيانات تسجيل الدخول؛ وبيانات مساحة العمل التي يضيفها العميل مثل المنتجات والخدمات والأسعار والمستندات؛ ومحتوى المحادثات والرسائل وبيانات العملاء التي يرسلها المستخدمون عبر القنوات المتصلة؛ وبيانات الاستخدام والسجلات التقنية اللازمة لتشغيل الخدمة وحمايتها. وقد تختلف البيانات بحسب الميزات والقنوات التي يفعّلها صاحب مساحة العمل.</Section>
  <Section title="3. كيف نستخدم المعلومات">نستخدم المعلومات لتشغيل حسابك ومساحة عملك، وإدارة المحادثات والقنوات، وتقديم وظائف الذكاء الاصطناعي بناءً على معلومات الشركة التي تزودنا بها، وتنفيذ التكاملات التي يفعّلها صاحب الحساب، وتقديم الدعم، وتحسين الأداء، ومنع إساءة الاستخدام، والامتثال للالتزامات القانونية.</Section>
  <Section title="4. خدمات الأطراف الأخرى">قد تعتمد بعض الوظائف على مزودين خارجيين يختارهم العميل أو تتطلبهم الخدمة، مثل خدمات الاستضافة وقواعد البيانات والمصادقة والذكاء الاصطناعي ومنصات المراسلة مثل Meta وWhatsApp وTelegram. عند تفعيل هذه الوظائف، قد تتم معالجة البيانات اللازمة لدى المزود المعني وفق شروطه وسياسة الخصوصية الخاصة به. كما تخضع الرسائل المرسلة عبر تلك المنصات لسياساتهم.</Section>
  <Section title="5. مشاركة البيانات وعزل مساحات العمل">لا نبيع البيانات الشخصية. تتم إتاحة بيانات مساحة العمل للمستخدمين المخولين داخل الشركة وفق صلاحيات الحساب. وتُستخدم البيانات التي تصل عبر التكاملات لتنفيذ الطلب الذي فوّض به العميل. ولا ينبغي للمستخدم إرسال بيانات لا يملك حق مشاركتها. وقد نفصح عن معلومات عند وجود التزام قانوني أو لحماية أمن الخدمة وحقوق مستخدميها.</Section>
  <Section title="6. الاحتفاظ بالبيانات وأمنها">نحتفظ بالمعلومات ما دامت لازمة لتقديم الخدمة أو للوفاء بالالتزامات القانونية وتسوية النزاعات وإنفاذ الاتفاقيات. نستخدم ضوابط تقنية وتنظيمية مناسبة لحماية المعلومات، لكن لا يمكن ضمان أمن أي نقل أو تخزين إلكتروني بصورة مطلقة. تقع على صاحب مساحة العمل مسؤولية إدارة صلاحيات فريقه وحماية بيانات الدخول ومفاتيح الربط.</Section>
  <Section title="7. حقوق المستخدم وطلبات الحذف">يمكنك طلب الوصول إلى بياناتك أو تصحيحها أو حذفها، مع مراعاة الالتزامات القانونية والبيانات التي يلزم الاحتفاظ بها لأسباب مشروعة. لتقديم طلب حذف، راجع صفحة <a className="font-bold text-emerald-700 underline" href="/data-deletion">حذف بيانات المستخدم</a> وأرسل الطلب من البريد المرتبط بحسابك.</Section>
  <Section title="8. خصوصية الأطفال والتغييرات">الخدمة موجهة للاستخدام التجاري ولا تستهدف الأطفال. قد نحدّث هذه السياسة من وقت لآخر، وسننشر النسخة المعدلة في هذه الصفحة مع تحديث تاريخ المراجعة.</Section>
  <Section title="9. التواصل">للاستفسارات المتعلقة بالخصوصية أو البيانات، تواصل عبر البريد: <a href="mailto:khalidalbuhiri@gmail.com" dir="ltr" className="font-semibold text-emerald-700 underline">khalidalbuhiri@gmail.com</a>.</Section>
 </PageShell>;
 if(page==="terms")return <PageShell page={page} standalone={standalone}>
  <Section title="1. قبول الشروط">تنظم هذه الشروط استخدام منصة Sello وخدماتها. بإنشاء حساب أو استخدام المنصة، فإنك توافق على هذه الشروط. إذا كنت تستخدم الخدمة نيابة عن شركة، فأنت تقر بأن لديك صلاحية إلزامها بهذه الشروط.</Section>
  <Section title="2. وصف الخدمة">توفر Sello أدوات لإدارة تواصل الشركات مع العملاء، وتنظيم المحادثات والعملاء والكتالوج وعروض الأسعار، والاستفادة من وظائف الذكاء الاصطناعي، وربط قنوات المراسلة والأنظمة الخارجية بحسب الميزات المتاحة وإعدادات الحساب.</Section>
  <Section title="3. الحسابات والأمان">يجب تقديم معلومات صحيحة والمحافظة على سرية بيانات الدخول ومفاتيح API ورموز الوصول. أنت مسؤول عن الأنشطة التي تتم من خلال حسابك، ويجب إبلاغنا عند الاشتباه في وصول غير مصرح به. يجوز لصاحب مساحة العمل منح الصلاحيات لأعضاء فريقه وإلغاؤها.</Section>
  <Section title="4. مسؤوليات العميل والمحتوى">تظل مسؤولاً عن قانونية البيانات والمحتوى الذي ترفعه أو ترسله، وعن امتلاك الأذونات اللازمة لمعالجة بيانات العملاء والتواصل معهم. يجب عدم استخدام Sello لإرسال رسائل غير مرغوبة أو مضللة أو مخالفة للقانون أو سياسات قنوات المراسلة، وعدم محاولة تجاوز ضوابط الأمان أو الوصول إلى بيانات مساحة عمل أخرى.</Section>
  <Section title="5. الذكاء الاصطناعي">قد تنتج وظائف الذكاء الاصطناعي إجابات غير مكتملة أو غير دقيقة. يجب مراجعة المعلومات الحساسة والقرارات التجارية قبل الاعتماد عليها، ولا تعد المخرجات بديلاً عن التحقق البشري أو المشورة المهنية. يتحمل العميل مسؤولية صحة بيانات الكتالوج والأسعار والسياسات التي يزود بها النظام.</Section>
  <Section title="6. القنوات والتكاملات الخارجية">يخضع استخدام WhatsApp وMeta وTelegram وغيرهما من الخدمات الخارجية لشروط وسياسات مزوديها، وقد يتطلب موافقتهم أو إعدادات مستقلة. لا تضمن Sello استمرار أو توافر خدمات الأطراف الأخرى، ولا تتحمل مسؤولية انقطاعها أو تغييرات واجهاتها أو قراراتهم المتعلقة بالحسابات.</Section>
  <Section title="7. الرسوم والتغييرات والتوافر">تُعرض تفاصيل الباقات والرسوم وحدود الاستخدام داخل المنصة أو في العرض المقدم للعميل. قد تتغير الميزات أو الحدود مع إشعار مناسب متى كان ذلك مطلوباً. نسعى للحفاظ على توافر الخدمة، لكن قد تحدث أعمال صيانة أو أعطال أو انقطاعات خارجة عن السيطرة.</Section>
  <Section title="8. الملكية الفكرية">تحتفظ Sello بحقوقها في المنصة وبرمجياتها وعلاماتها. ويحتفظ العميل بحقوقه في المحتوى والبيانات التي يقدمها، ويمنح Sello الإذن المحدود اللازم لمعالجتها بغرض تشغيل الخدمة وتقديم الميزات المطلوبة.</Section>
  <Section title="9. التعليق والإنهاء">يجوز تقييد أو تعليق الوصول عند وجود مخالفة لهذه الشروط أو تهديد لأمن الخدمة أو حقوق الآخرين، مع مراعاة الإشعار والإجراءات المناسبة حيثما أمكن. ويمكن للعميل التوقف عن استخدام الخدمة وطلب حذف بياناته وفق صفحة حذف البيانات، مع مراعاة متطلبات الاحتفاظ القانونية.</Section>
  <Section title="10. حدود المسؤولية والتواصل">إلى الحد الذي يسمح به القانون، تقدم الخدمة وفق توافرها الفعلي ولا نضمن خلوها من الأخطاء أو ملاءمتها لكل غرض. لا تستبعد هذه الشروط أي مسؤولية لا يجوز استبعادها قانوناً. للاستفسارات: <a href="mailto:khalidalbuhiri@gmail.com" dir="ltr" className="font-semibold text-emerald-700 underline">khalidalbuhiri@gmail.com</a>.</Section>
 </PageShell>;
 return <PageShell page={page} standalone={standalone}>
  <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4 text-emerald-900"><div className="flex items-center gap-2 font-black"><LockKeyhole size={18}/>حقك في طلب حذف بياناتك</div><p className="mt-2">يمكن لمستخدم Sello أو الشخص الذي استُخدمت بياناته ضمن محادثة عبر قنوات متصلة أن يطلب مراجعة البيانات المرتبطة به وحذف ما يجوز حذفه.</p></div>
  <Section title="كيفية تقديم الطلب">أرسل رسالة من بريدك الإلكتروني إلى <a href="mailto:khalidalbuhiri@gmail.com?subject=Sello%20Data%20Deletion%20Request" dir="ltr" className="font-bold text-emerald-700 underline">khalidalbuhiri@gmail.com</a> بعنوان: طلب حذف بيانات Sello. اذكر اسمك، والبريد أو رقم الهاتف المرتبط بالحساب أو المحادثة، واسم الشركة أو مساحة العمل إن كان ذلك معروفاً، والقناة التي جرى التواصل من خلالها. لا ترسل كلمات المرور أو رموز التحقق أو مفاتيح API.</Section>
  <Section title="التحقق ومعالجة الطلب">قد نطلب معلومات إضافية معقولة للتحقق من هويتك أو من صلاحيتك في تقديم الطلب، ولتحديد البيانات المقصودة. بعد التحقق، سنراجع الطلب ونتخذ الإجراء المناسب خلال مدة معقولة، وقد نتواصل مع الشركة صاحبة مساحة العمل إذا كانت هي المتحكمة في بيانات العملاء أو المحادثات.</Section>
  <Section title="ما الذي يمكن حذفه؟">قد يشمل الطلب بيانات الحساب أو معلومات الاتصال أو سجلات المحادثات المرتبطة بك، بحسب طبيعة البيانات والصلاحيات والالتزامات القانونية. قد نحتفظ بقدر محدود من المعلومات عندما يلزم ذلك للامتثال للقانون أو منع الاحتيال أو حماية أمن الخدمة أو تسوية النزاعات، كما قد تبقى نسخ احتياطية لفترة محدودة وفق دورة النسخ الاحتياطي.</Section>
  <Section title="حذف حساب الشركة">إذا كنت مسؤول مساحة العمل وتريد إغلاق حساب الشركة وحذف بياناتها، يرجى توضيح ذلك صراحة في الطلب وإثبات صلاحيتك كمسؤول. حذف حساب المستخدم وحده لا يعني بالضرورة حذف جميع البيانات التي تحتفظ بها الشركة أو منصات المراسلة الخارجية.</Section>
  <Section title="بيانات لدى أطراف أخرى">إذا كانت البيانات موجودة لدى Meta أو WhatsApp أو Telegram أو مزود خارجي آخر، فقد يلزم تقديم طلب منفصل إلى ذلك المزود وفق سياساته وأدواته. حذف البيانات من Sello لا يضمن حذفها تلقائياً من أنظمة الأطراف الأخرى.</Section>
  <Section title="التواصل">للمتابعة أو الاستفسار عن الطلب، راسل <a href="mailto:khalidalbuhiri@gmail.com" dir="ltr" className="font-bold text-emerald-700 underline">khalidalbuhiri@gmail.com</a>.</Section>
 </PageShell>;
}
