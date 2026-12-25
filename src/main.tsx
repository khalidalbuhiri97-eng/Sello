import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

type BoundaryState = { error: Error | null };
class AppErrorBoundary extends React.Component<React.PropsWithChildren, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[Sello] Application render failed:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <main dir="rtl" style={{minHeight:'100dvh',display:'grid',placeItems:'center',padding:24,background:'#f8fafc',fontFamily:'system-ui,sans-serif',color:'#0f172a'}}>
          <section style={{width:'100%',maxWidth:520,background:'#fff',border:'1px solid #e2e8f0',borderRadius:20,padding:24,boxShadow:'0 12px 40px rgba(15,23,42,.08)'}}>
            <div style={{fontSize:13,fontWeight:800,color:'#047857',letterSpacing:1}}>SELLO</div>
            <h1 style={{fontSize:22,fontWeight:800,margin:'12px 0'}}>تعذر تشغيل واجهة سيلو</h1>
            <p style={{fontSize:14,lineHeight:1.8,color:'#475569'}}>حدث خطأ أثناء تحميل إحدى مكونات التطبيق. بياناتك لم يتم حذفها أو تعديلها. أعد تحميل الصفحة، وإذا استمرت المشكلة أرسل لنا رمز الخطأ أدناه.</p>
            <pre dir="ltr" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',background:'#f1f5f9',padding:12,borderRadius:10,fontSize:12,color:'#334155'}}>{this.state.error.message || 'Unknown application error'}</pre>
            <button onClick={() => window.location.reload()} style={{width:'100%',padding:13,border:0,borderRadius:12,background:'#047857',color:'#fff',fontWeight:700}}>إعادة تحميل التطبيق</button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  document.body.innerHTML = '<main dir="rtl" style="padding:32px;font-family:system-ui">تعذر العثور على نقطة تشغيل تطبيق Sello.</main>';
} else {
  createRoot(rootElement).render(
    <React.StrictMode>
      <React.Suspense fallback={<main dir="rtl" style={{minHeight:'100dvh',display:'grid',placeItems:'center',fontFamily:'system-ui,sans-serif',color:'#64748b'}}>جارٍ تحميل Sello…</main>}>
        <AppErrorBoundary><App /></AppErrorBoundary>
      </React.Suspense>
    </React.StrictMode>
  );
}
