import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ClerkProvider, Show, SignIn, SignUp, useClerk } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { shadcn } from '@clerk/themes';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  AccountRole, ApplicantStatus, DeliveryMethod, RequestStatus, StudentCategory,
  TranscriptType, UploadUrlInputDocumentType,
} from '@workspace/api-client-react';
import {
  getGetAdminPricingQueryKey, getGetDashboardSummaryQueryKey, getGetPrivateDocumentQueryKey, getGetRequestQuoteQueryKey, getGetRequestTimelineQueryKey,
  getGetTranscriptRequestQueryKey, getListHostQueueQueryKey, getListMyRequestsQueryKey,
  getListStaffAccountsQueryKey,
  getListTranscriptServicesQueryKey, useAssignStaffRole, useCancelTranscriptRequest, useCreateDeliveryRate, useCreateTranscriptRequest,
  useGetAdminPricing, useGetDashboardSummary, useGetPrivateDocument, useGetRequestQuote,
  useGetRequestTimeline, useGetTranscriptRequest, useHealthCheck, useListHostQueue,
  useListDeliveryRates, useListMyRequests, useListStaffAccounts, useListTranscriptServices, useRequestUploadUrl, useStartRequestCheckout,
  useUpdateDeliveryRate, useUpdateRequestStatus, useUpdateServicePricing, useUpdateStaffRole,
} from '@workspace/api-client-react';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check,
  CheckCircle2, ChevronDown, CircleHelp, Clock3, FileCheck2, FileLock2, FileText,
  GraduationCap, LockKeyhole, LogIn, LogOut, Menu, RefreshCw, Search, ShieldCheck,
  UploadCloud, WalletCards, X,
} from 'lucide-react';
import { Link, Redirect, Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import type { TranscriptRequest, TranscriptType as TranscriptTypeValue } from '@workspace/api-client-react';
import NotFound from '@/pages/not-found';

const queryClient = new QueryClient();
const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
function stripBase(path: string) {
  return basePath && path.startsWith(basePath) ? path.slice(basePath.length) || '/' : path;
}
if (!clerkPubKey) throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY in .env file');

const clerkAppearance = {
  theme: shadcn, cssLayerName: 'clerk',
  options: { logoPlacement: 'inside' as const, logoLinkUrl: basePath || '/', logoImageUrl: `${window.location.origin}${basePath}/logo.svg` },
  variables: {
    colorPrimary: '#173b58', colorForeground: '#203342', colorMutedForeground: '#657783',
    colorDanger: '#a9443d', colorBackground: '#fffdf7', colorInput: '#fffdf7',
    colorInputForeground: '#203342', colorNeutral: '#d8d6c9', fontFamily: 'DM Sans',
    borderRadius: '0.8rem',
  },
  elements: {
    rootBox: 'w-full flex justify-center', cardBox: 'bg-[#fffdf7] rounded-2xl w-[440px] max-w-full overflow-hidden shadow-xl',
    card: '!shadow-none !border-0 !bg-transparent !rounded-none', footer: '!shadow-none !border-0 !bg-transparent !rounded-none',
    headerTitle: 'text-[#203342] font-bold', headerSubtitle: 'text-[#657783]', socialButtonsBlockButtonText: 'text-[#203342]',
    formFieldLabel: 'text-[#31495a] font-semibold', footerActionLink: 'text-[#173b58] font-semibold',
    footerActionText: 'text-[#657783]', dividerText: 'text-[#657783]', identityPreviewEditButton: 'text-[#173b58]',
    formFieldSuccessText: 'text-[#246d58]', alertText: 'text-[#203342]', logoBox: 'mb-2', logoImage: 'max-h-11',
    socialButtonsBlockButton: 'border-[#d8d6c9] hover:bg-[#f2efe4]', formButtonPrimary: 'bg-[#173b58] hover:bg-[#245474]',
    formFieldInput: 'bg-[#fffdf7] border-[#d8d6c9] text-[#203342]', footerAction: 'border-t border-[#e6e2d5]',
    dividerLine: 'bg-[#d8d6c9]', alert: 'border-[#e2b5a9]', otpCodeFieldInput: 'border-[#d8d6c9]',
    formFieldRow: 'mb-4', main: 'gap-4',
  },
};

const currency = (amount?: number | null) => new Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS', minimumFractionDigits: 2 }).format(amount ?? 0);
const title = (value?: string | null) => (value ?? '').replaceAll('_', ' ').replace(/\b\w/g, (s) => s.toUpperCase());
const date = (value?: string) => value ? new Date(value).toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const statusTone: Record<string, string> = {
  awaiting_payment: 'gold', paid: 'blue', verifying: 'blue', processing: 'teal',
  collected: 'teal', dispatched: 'teal', completed: 'green', issue: 'red',
  cancelled: 'muted', refunded: 'muted',
};
function nextStatuses(
  request: TranscriptRequest,
  previousStatus?: RequestStatus,
  isAdmin = false,
): RequestStatus[] {
  if (request.status === RequestStatus.awaiting_payment ||
      request.status === RequestStatus.completed ||
      request.status === RequestStatus.cancelled ||
      request.status === RequestStatus.refunded) return [];
  if (request.status === RequestStatus.issue) {
    return [
      ...(previousStatus ? [previousStatus] : []),
      ...(isAdmin ? [RequestStatus.cancelled] : []),
    ];
  }
  if (request.status === RequestStatus.paid) return [RequestStatus.verifying];
  if (request.status === RequestStatus.verifying) return [RequestStatus.processing, RequestStatus.issue];
  if (request.status === RequestStatus.processing) return [RequestStatus.collected, RequestStatus.issue];
  if (request.status === RequestStatus.collected) {
    return request.deliveryMethod === DeliveryMethod.courier
      ? [RequestStatus.dispatched, RequestStatus.issue]
      : [RequestStatus.completed, RequestStatus.issue];
  }
  if (request.status === RequestStatus.dispatched) return [RequestStatus.completed, RequestStatus.issue];
  return [];
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}
function Brand({ light = false }: { light?: boolean }) {
  return <Link href="/" className={`brand ${light ? 'brand-light' : ''}`} data-testid="link-brand-home">
    <span className="brand-mark"><GraduationCap size={20} strokeWidth={1.8} /></span>
    <span><strong>TTU</strong><small>TRANSCRIPT SERVICES</small></span>
  </Link>;
}
function PublicNav() {
  return <header className="public-nav"><Brand />
    <nav><a href="#how-it-works">How it works</a><a href="#fees">Fees & timing</a></nav>
    <div className="nav-actions"><Link href="/sign-in" className="nav-signin" data-testid="link-sign-in"><LogIn size={16} /> Sign in</Link><Link href="/sign-up" className="button button-primary button-small" data-testid="link-create-account">Create account <ArrowRight size={15}/></Link></div>
  </header>;
}
function Home() {
  const services = useListTranscriptServices();
  const health = useHealthCheck();
  return <main className="public-home">
    <PublicNav />
    <section className="hero">
      <div className="hero-copy">
        <div className="eyebrow"><span className="live-dot"/>{health.isLoading ? 'SECURE SERVICE PORTAL' : health.isError ? 'SERVICE STATUS · CHECK CONNECTION' : 'TAKORADI TECHNICAL UNIVERSITY'}</div>
        <h1>Your academic record,<br/><em>handled with care.</em></h1>
        <p className="hero-lede">Request an official transcript, follow each step as it happens, and know exactly what to expect — from submission to delivery.</p>
        <div className="hero-cta"><Link href="/sign-up" className="button button-gold" data-testid="link-start-request">Start a request <ArrowRight size={17}/></Link><Link href="/sign-in" className="text-link" data-testid="link-track-request">Already have an account? <span>Sign in</span></Link></div>
        <div className="trust-row"><span><ShieldCheck size={16}/> Private by design</span><span><FileCheck2 size={16}/> Issued by university staff</span></div>
      </div>
      <div className="hero-art" aria-label="Illustration of academic documents"><div className="art-orbit orbit-a"/><div className="art-orbit orbit-b"/>
        <div className="document-sheet"><div className="seal"><GraduationCap size={30}/></div><div className="doc-micro">TAKORADI TECHNICAL UNIVERSITY</div><div className="doc-rule"/><div className="doc-head">ACADEMIC<br/>TRANSCRIPT</div><div className="doc-lines"><i/><i/><i/><i/></div><div className="doc-stamp">REQUEST<br/>TRACKED</div></div>
        <div className="float-tag tag-secure"><LockKeyhole size={16}/><span><b>Protected</b><small>Your documents stay private</small></span></div>
        <div className="float-tag tag-tracking"><span className="tag-check"><Check size={16}/></span><span><b>Every step visible</b><small>Track your request live</small></span></div>
        <div className="art-ribbon">ACADEMIC SERVICES · EST. 1954</div>
      </div>
    </section>
    <section className="proof-strip"><div><strong>01</strong><span>Choose your transcript<br/>and delivery option</span></div><ArrowRight/><div><strong>02</strong><span>Submit your details<br/>securely online</span></div><ArrowRight/><div><strong>03</strong><span>Track university progress<br/>in your portal</span></div></section>
    <section className="section services-section" id="fees"><div className="section-intro"><div className="eyebrow eyebrow-dark">CLEAR FEES, NO SURPRISES</div><h2>Know the cost<br/>before you begin.</h2><p>Fees are set by the university in Ghana cedis. Your final quote is confirmed before payment.</p></div>
      {services.isLoading ? <div className="service-grid">{[1,2,3].map(n=><div className="service-card skeleton" key={n}/>)}</div> : services.isError ? <InlineError retry={()=>services.refetch()} /> : (services.data??[]).some(s=>s.active) ? <div className="service-grid">{(services.data ?? []).filter(s=>s.active).map((s,i)=><article className="service-card" key={s.type} data-testid={`service-${s.type}`}><div className="service-top"><span className="service-index">0{i+1}</span><span className="service-icon"><FileText size={19}/></span></div><h3>{s.name}</h3><p>{s.description}</p><div className="service-price">{s.priceGhs===null?'Not configured':currency(s.priceGhs)} <small>{s.priceGhs===null?'':'per copy'}</small></div><div className="service-time"><Clock3 size={14}/> {s.expectedDaysMin===null||s.expectedDaysMax===null?'Turnaround not configured':`Typically ${s.expectedDaysMin}–${s.expectedDaysMax} working days`}</div></article>)}</div> : <div className="service-unavailable" role="status"><Clock3 size={19}/><div><h3>Request intake is not open yet</h3><p>Approved services, prices, turnaround times and delivery regions will appear here after they are configured.</p></div></div>}
    </section>
    <section className="how-section" id="how-it-works"><div className="how-left"><div className="eyebrow">A CLEAR PATH FORWARD</div><h2>From request<br/>to <em>ready.</em></h2><p>Your request is handled by the university team, with a timestamped record of every status change.</p><Link href="/sign-up" className="button button-outline-light" data-testid="link-how-start">Make your request <ArrowRight size={16}/></Link></div>
      <div className="steps-stack"><div className="how-step"><b>01</b><div><h3>Tell us what you need</h3><p>Choose transcript type, copies and delivery. See the full GHS quote upfront.</p></div><CheckCircle2 size={19}/></div><div className="how-step"><b>02</b><div><h3>University verification</h3><p>Staff verify your student details and supporting documents.</p></div><Clock3 size={19}/></div><div className="how-step"><b>03</b><div><h3>Processing & dispatch</h3><p>Follow progress through completion, collection or courier dispatch.</p></div><ArrowUpRight size={19}/></div></div></section>
    <section className="assurance-section"><div className="assurance-icon"><FileLock2 size={23}/></div><div><div className="eyebrow eyebrow-dark">YOUR INFORMATION IS PROTECTED</div><h2>Private documents.<br/><span>University-side access only.</span></h2><p>Identity and supporting files are uploaded directly to secure storage. Access is limited to authorized university staff handling your request.</p></div><div className="assurance-seal"><ShieldCheck size={31}/><span>SECURE<br/>BY DESIGN</span></div></section>
    <footer className="public-footer"><Brand light/><span>Takoradi Technical University · Academic Services</span><span className="footer-scope">This portal coordinates requests; authorized university staff issue records. It does not create or alter academic records.</span></footer>
  </main>;
}
function InlineError({ retry }: { retry: () => void }) {
  return <div className="inline-error" role="alert"><CircleHelp size={18}/><span>We couldn't load this information.</span><button onClick={retry} className="button button-quiet" data-testid="button-retry"><RefreshCw size={14}/> Try again</button></div>;
}
function SignedInHome() { return <><Show when="signed-in"><SignedInRedirect/></Show><Show when="signed-out"><Home/></Show></>; }
function SignedInRedirect() {
  const summary = useGetDashboardSummary();
  if (summary.isLoading) return <main className="auth-screen"><LoadingPage/></main>;
  if (summary.isError) return <main className="auth-screen"><ErrorPage retry={()=>summary.refetch()}/></main>;
  const destination = summary.data?.role === 'admin' ? '/admin/pricing' : summary.data?.role === 'host' ? '/staff/queue' : '/app';
  return <Redirect to={destination}/>;
}
function Protected({ children, role, roles }: { children: ReactNode; role?: string; roles?: string[] }) {
  return <><Show when="signed-out"><Redirect to="/"/></Show><Show when="signed-in"><RoleGate role={role} roles={roles}>{children}</RoleGate></Show></>;
}
function RoleGate({ children, role, roles }: { children: ReactNode; role?: string; roles?: string[] }) {
  const summary = useGetDashboardSummary();
  if (summary.isLoading) return <PortalFrame><LoadingPage/></PortalFrame>;
  if (summary.isError) return <PortalFrame><ErrorPage retry={()=>summary.refetch()} /></PortalFrame>;
  const allowed = roles ?? (role ? [role] : []);
  if (allowed.length && !allowed.includes(summary.data?.role ?? '')) return <PortalFrame><Unauthorized role={roles ? 'authorized staff' : role ?? 'account'}/></PortalFrame>;
  return <>{children}</>;
}
function PortalFrame({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const summary = useGetDashboardSummary();
  return <div className="portal-layout">
      <aside className={`side-nav ${open?'side-open':''}`}><div className="side-brand"><Brand light/><button className="mobile-close" aria-label="Close navigation" onClick={()=>setOpen(false)}><X/></button></div><div className="side-caption">STUDENT SERVICES</div>{summary.data?.role==='applicant'&&<><Link href="/app" className="side-link" data-testid="nav-overview"><span className="side-glyph"><BookOpen size={17}/></span>Overview</Link><Link href="/app/requests/new" className="side-link" data-testid="nav-new-request"><span className="side-glyph"><FileText size={17}/></span>New request</Link></>}{(summary.data?.role==='host'||summary.data?.role==='admin')&&<Link href="/staff/queue" className="side-link" data-testid="nav-host-queue"><span className="side-glyph"><FileCheck2 size={17}/></span>Work queue</Link>}{summary.data?.role==='admin'&&<Link href="/admin/pricing" className="side-link" data-testid="nav-admin-pricing"><span className="side-glyph"><WalletCards size={17}/></span>Pricing</Link>}<div className="side-foot"><span className="side-lock"><ShieldCheck size={15}/> Secure portal</span><SignOutControl/></div></aside>
    {open&&<button className="side-backdrop" onClick={()=>setOpen(false)} aria-label="Close navigation"/>}
    <section className="portal-main"><header className="portal-top"><button className="mobile-menu" onClick={()=>setOpen(true)} aria-label="Open navigation"><Menu/></button><div className="breadcrumb">Academic services <span>/</span> <b>Transcript portal</b></div><div className="portal-user"><span className="user-avatar">TT</span><span>My portal</span><SignOutControl compact/></div></header>{children}</section>
  </div>;
}
function SignOutControl({ compact=false }: {compact?:boolean}) {
  const {signOut}=useClerk();
  return <button onClick={()=>signOut({redirectUrl:basePath||'/'})} className={`signout ${compact?'signout-compact':''}`} data-testid="button-sign-out"><LogOut size={15}/>{compact?'':'Sign out'}</button>;
}
function LoadingPage() { return <main className="page-content"><div className="skeleton skeleton-title"/><div className="skeleton skeleton-panel"/><div className="skeleton skeleton-panel"/></main>; }
function ErrorPage({retry}:{retry:()=>void}) { return <main className="page-content"><div className="empty-state"><span className="empty-icon"><RefreshCw/></span><h2>We couldn't reach your portal.</h2><p>Your information is safe. Try again in a moment.</p><button className="button button-primary" onClick={retry} data-testid="button-retry-page">Retry <RefreshCw size={15}/></button></div></main>; }
function Unauthorized({role}:{role:string}) { return <main className="page-content"><div className="empty-state"><span className="empty-icon"><LockKeyhole/></span><h2>This area is restricted.</h2><p>Your account does not have {title(role)} access. If you believe this is an error, contact the university service administrator.</p><Link href="/app" className="button button-primary" data-testid="link-back-portal">Return to my portal <ArrowRight size={15}/></Link></div></main>; }
function PageHeading({eyebrow,heading,sub,action}:{eyebrow:string;heading:string;sub?:ReactNode;action?:ReactNode}) { return <div className="page-heading"><div><div className="eyebrow eyebrow-dark">{eyebrow}</div><h1>{heading}</h1>{sub&&<p>{sub}</p>}</div>{action}</div>; }
function Status({value}:{value:string}) { return <span className={`status-pill status-${statusTone[value]||'muted'}`} data-testid={`status-${value}`}><i/>{title(value)}</span>; }
function RequestRow({request}:{request:TranscriptRequest}) {
  return <Link href={`/app/requests/${request.id}`} className="request-row" data-testid={`request-row-${request.id}`}><div className="request-icon"><FileText size={18}/></div><div className="request-description"><b>{title(request.transcriptType)} transcript</b><span>{request.trackingCode} · {request.copyCount} {request.copyCount===1?'copy':'copies'}</span></div><div className="request-date">{date(request.createdAt)}</div><Status value={request.status}/><ArrowRight size={17} className="row-arrow"/></Link>;
}
function ApplicantHome() {
  const summary=useGetDashboardSummary(); const requests=useListMyRequests(); const services=useListTranscriptServices();
  if(summary.isLoading||requests.isLoading||services.isLoading)return <PortalFrame><LoadingPage/></PortalFrame>;
  if(summary.isError)return <PortalFrame><ErrorPage retry={()=>summary.refetch()}/></PortalFrame>;
  if(requests.isError)return <PortalFrame><ErrorPage retry={()=>requests.refetch()}/></PortalFrame>;
  if(services.isError)return <PortalFrame><ErrorPage retry={()=>services.refetch()}/></PortalFrame>;
  const s=summary.data!;
  const accepting=(services.data??[]).some(service=>service.active);
  return <PortalFrame><main className="page-content"><PageHeading eyebrow="YOUR TRANSCRIPT DESK" heading="Welcome back." sub="Your requests, their progress, and what comes next." action={accepting?<Link href="/app/requests/new" className="button button-primary" data-testid="button-new-request"><span className="plus-mark">+</span> New request</Link>:undefined}/>
    {!accepting&&<div className="setup-notice" role="status"><Clock3 size={17}/><span>New request intake is not open yet. Approved services and fees will appear here when configured.</span></div>}
    <div className="metric-row"><div className="metric-card metric-feature"><span className="metric-label">In progress</span><strong>{s.activeRequests}</strong><span className="metric-foot"><span className="metric-dot"/>University is working on these</span></div><div className="metric-card"><span className="metric-label">All requests</span><strong>{s.totalRequests}</strong><span className="metric-foot">Since you joined</span></div><div className="metric-card"><span className="metric-label">Completed</span><strong>{s.completedRequests}</strong><span className="metric-foot">Ready or delivered</span></div><div className="metric-card metric-awaiting"><span className="metric-label">Awaiting payment</span><strong>{s.awaitingPayment}</strong><span className="metric-foot">Continue checkout when ready</span></div></div>
    <section className="panel requests-panel"><div className="panel-heading"><div><div className="eyebrow eyebrow-dark">REQUEST HISTORY</div><h2>Your requests</h2></div><span className="count-chip">{requests.data?.length ?? 0} total</span></div>
      {requests.data?.length ? <div className="request-list">{requests.data.map(r=><RequestRow key={r.id} request={r}/>)}</div>:<div className="empty-compact"><span className="empty-icon"><FileText/></span><h3>{accepting?'No requests yet':'Request intake is being configured'}</h3><p>{accepting?'Your transcript requests will appear here as soon as you submit one.':'The university will publish approved services and fees before opening submissions.'}</p>{accepting&&<Link href="/app/requests/new" className="button button-primary" data-testid="link-first-request">Start your first request <ArrowRight size={15}/></Link>}</div>}
    </section><div className="privacy-note"><ShieldCheck size={16}/><span><b>Secure by design.</b> Documents are only visible to authorized staff processing your request.</span></div>
  </main></PortalFrame>;
}
type Draft = {
  transcriptType: TranscriptTypeValue; copyCount:number; deliveryMethod:'digital'|'courier'; deliveryRegion:string;
  studentName:string; studentIndex:string; studentCategory:string; programme:string; department:string;
  applicantStatus:string; admissionYear:number; completionYear:string; phone:string; reason:string;
  identityObjectPath:string; supportingObjectPath:string; foreignInstitution:string; foreignCountry:string;
  recipientName:string; recipientPhone:string; deliveryCity:string; deliveryAddress:string;
};
const initialDraft:Draft={transcriptType:TranscriptType.academic,copyCount:1,deliveryMethod:DeliveryMethod.digital,deliveryRegion:'',studentName:'',studentIndex:'',studentCategory:StudentCategory.hnd,programme:'',department:'',applicantStatus:ApplicantStatus.graduate,admissionYear:2020,completionYear:'',phone:'',reason:'',identityObjectPath:'',supportingObjectPath:'',foreignInstitution:'',foreignCountry:'',recipientName:'',recipientPhone:'',deliveryCity:'',deliveryAddress:''};
function RequestWizard() {
  const [draft,setDraft]=useState(initialDraft);const [step,setStep]=useState(0);const [error,setError]=useState('');const [uploading,setUploading]=useState('');
  const upload=useRequestUploadUrl();const create=useCreateTranscriptRequest();const rates=useListDeliveryRates();const services=useListTranscriptServices();const qc=useQueryClient();const [,go]=useLocation();
  const quoteParams={transcriptType:draft.transcriptType,copyCount:draft.copyCount,deliveryMethod:draft.deliveryMethod,...(draft.deliveryRegion?{deliveryRegion:draft.deliveryRegion}:{})};
  const quote=useGetRequestQuote(quoteParams,{query:{queryKey:getGetRequestQuoteQueryKey(quoteParams),enabled:step===2}});
  const set=(key:keyof Draft,value:string|number)=>setDraft(d=>({...d,[key]:value}));
  async function uploadFile(file:File,kind:'identity'|'supporting_letter') {
    setError('');setUploading(kind);
    try {
      const allowed=['application/pdf','image/jpeg','image/png'];
      if(!allowed.includes(file.type)||file.size>10485760)throw new Error('Choose a PDF, JPG or PNG up to 10 MB.');
      const result=await upload.mutateAsync({data:{name:file.name,size:file.size,contentType:file.type as 'application/pdf'|'image/jpeg'|'image/png',documentType:kind==='identity'?UploadUrlInputDocumentType.identity:UploadUrlInputDocumentType.supporting_letter}});
      const response=await fetch(result.uploadURL,{method:'PUT',headers:{'Content-Type':file.type},body:file});
      if(!response.ok)throw new Error('The file could not be uploaded. Please try again.');
      set(kind==='identity'?'identityObjectPath':'supportingObjectPath',result.objectPath);
    } catch(e){setError(e instanceof Error?e.message:'Upload failed. Please try again.');}
    finally{setUploading('');}
  }
  function next() {
    setError('');
    if(step===0&&(!draft.studentName.trim()||!draft.studentIndex.trim()||!draft.programme.trim()||!draft.phone.trim()||!draft.reason.trim()||!draft.identityObjectPath)){setError('Complete the required fields and upload proof of identity before continuing.');return;}
    if(step===1&&!services.data?.some(service=>service.type===draft.transcriptType&&service.active)){setError('This transcript service is not accepting requests yet. Please return when the university has configured its approved price and turnaround.');return;}
    if(step===1&&draft.deliveryMethod==='courier'&&(!draft.deliveryRegion||!draft.deliveryAddress.trim())){setError('Choose a delivery region and enter a complete delivery address.');return;}
    setStep(s=>Math.min(2,s+1));
  }
  async function submit(e:FormEvent) {
    e.preventDefault();setError('');
    const data={...draft,copyCount:Number(draft.copyCount),studentCategory:draft.studentCategory as typeof StudentCategory[keyof typeof StudentCategory],applicantStatus:draft.applicantStatus as typeof ApplicantStatus[keyof typeof ApplicantStatus],admissionYear:Number(draft.admissionYear),completionYear:draft.completionYear?Number(draft.completionYear):null,department:draft.department||null,deliveryRegion:draft.deliveryMethod==='courier'?draft.deliveryRegion:null,supportingObjectPath:draft.supportingObjectPath||null,foreignInstitution:draft.transcriptType==='foreign_transcript'?draft.foreignInstitution||null:null,foreignCountry:draft.transcriptType==='foreign_transcript'?draft.foreignCountry||null:null,recipientName:draft.deliveryMethod==='courier'?draft.recipientName||null:null,recipientPhone:draft.deliveryMethod==='courier'?draft.recipientPhone||null:null,deliveryCity:draft.deliveryMethod==='courier'?draft.deliveryCity||null:null,deliveryAddress:draft.deliveryMethod==='courier'?draft.deliveryAddress||null:null};
    try{const created=await create.mutateAsync({data});await qc.invalidateQueries({queryKey:getListMyRequestsQueryKey()});await qc.invalidateQueries({queryKey:getGetDashboardSummaryQueryKey()});go(`/app/requests/${created.id}`);}catch(e){setError(e instanceof Error?e.message:'Your request could not be submitted. Please review and try again.');}
  }
  return <PortalFrame><main className="page-content wizard-content"><Link href="/app" className="back-link" data-testid="link-wizard-back"><ArrowLeft size={15}/> Back to overview</Link><PageHeading eyebrow="NEW TRANSCRIPT REQUEST" heading="Let's get this right." sub="A few details help us verify and deliver your academic record."/>
    <div className="wizard-progress"><div className="wizard-progress-bar"><i style={{width:`${((step+1)/3)*100}%`}}/></div><div className="wizard-step-labels">{['Student details','Transcript & delivery','Review & submit'].map((x,i)=><span key={x} className={i===step?'current':i<step?'done':''}><b>{String(i+1).padStart(2,'0')}</b>{x}</span>)}</div></div>
    <form onSubmit={submit} className="wizard-grid"><div className="wizard-main">
      {step===0&&<section className="panel form-panel"><div className="form-section-head"><span className="form-step">01</span><div><h2>Student information</h2><p>Enter your details as they appear in university records.</p></div></div><div className="field-grid">
        <Field label="Full name" required><input data-testid="input-student-name" value={draft.studentName} onChange={e=>set('studentName',e.target.value)} placeholder="Name used during your studies"/></Field>
        <Field label="Student index number" required><input data-testid="input-student-index" value={draft.studentIndex} onChange={e=>set('studentIndex',e.target.value)} placeholder="e.g. HND/IT/20/0042"/></Field>
        <Field label="Programme of study" required><input data-testid="input-programme" value={draft.programme} onChange={e=>set('programme',e.target.value)} placeholder="Your programme"/></Field>
        <Field label="Department"><input data-testid="input-department" value={draft.department} onChange={e=>set('department',e.target.value)} placeholder="Department name"/></Field>
        <Field label="Student category"><select data-testid="select-student-category" value={draft.studentCategory} onChange={e=>set('studentCategory',e.target.value)}>{Object.values(StudentCategory).map(v=><option key={v} value={v}>{title(v)}</option>)}</select></Field>
        <Field label="Current status"><select data-testid="select-applicant-status" value={draft.applicantStatus} onChange={e=>set('applicantStatus',e.target.value)}><option value={ApplicantStatus.graduate}>Graduate</option><option value={ApplicantStatus.continuing}>Continuing student</option></select></Field>
        <Field label="Admission year" required><input type="number" min="1950" max="2100" data-testid="input-admission-year" value={draft.admissionYear} onChange={e=>set('admissionYear',e.target.value)}/></Field>
        <Field label="Completion year"><input type="number" min="1950" max="2100" data-testid="input-completion-year" value={draft.completionYear} onChange={e=>set('completionYear',e.target.value)} placeholder="If completed"/></Field>
        <Field label="Phone number" required><input data-testid="input-phone" value={draft.phone} onChange={e=>set('phone',e.target.value)} placeholder="+233 …"/></Field>
        <Field label="Reason for request" required wide><textarea data-testid="input-reason" value={draft.reason} onChange={e=>set('reason',e.target.value)} placeholder="For example: postgraduate admission at …" rows={3}/></Field>
        <Field label="Proof of identity" required wide><UploadField label="Upload an ID document" path={draft.identityObjectPath} busy={uploading==='identity'} onFile={f=>uploadFile(f,'identity')} testId="input-identity-file"/></Field>
        <Field label="Supporting letter (optional)" wide><UploadField label="Upload supporting document" path={draft.supportingObjectPath} busy={uploading==='supporting_letter'} onFile={f=>uploadFile(f,'supporting_letter')} testId="input-supporting-file"/></Field>
      </div></section>}
      {step===1&&<section className="panel form-panel"><div className="form-section-head"><span className="form-step">02</span><div><h2>Transcript & delivery</h2><p>Choose the official record and how it should reach you.</p></div></div><div className="field-grid">
        {services.isLoading&&<p className="field-hint" role="status">Checking which services are accepting requests…</p>}
        {services.isError&&<InlineError retry={()=>services.refetch()}/>}
        {!services.isLoading&&!services.isError&&!(services.data??[]).some(service=>service.active)&&<p className="field-hint" role="status">No transcript services are accepting requests yet. The university must configure approved prices and turnaround times first.</p>}
        <Field label="Transcript type" required wide><div className="choice-row">{Object.values(TranscriptType).map(v=>{const available=(services.data??[]).some(service=>service.type===v&&service.active);return <button type="button" key={v} disabled={!available} onClick={()=>set('transcriptType',v)} className={`choice-card ${draft.transcriptType===v&&available?'selected':''}`} data-testid={`choice-transcript-${v}`}><FileText size={18}/><b>{title(v)}</b><small>{v==='academic'?'Academic record':v==='english_proficiency'?'English language certification':'For institutions abroad'}{available?'':' · Not available yet'}</small></button>})}</div></Field>
        {draft.transcriptType==='foreign_transcript'&&<><Field label="Receiving institution" required><input data-testid="input-foreign-institution" value={draft.foreignInstitution} onChange={e=>set('foreignInstitution',e.target.value)} placeholder="Institution name"/></Field><Field label="Country" required><input data-testid="input-foreign-country" value={draft.foreignCountry} onChange={e=>set('foreignCountry',e.target.value)} placeholder="Destination country"/></Field></>}
        <Field label="Number of copies" required><select data-testid="select-copy-count" value={draft.copyCount} onChange={e=>set('copyCount',Number(e.target.value))}>{Array.from({length:10},(_,i)=><option value={i+1} key={i+1}>{i+1} {i===0?'copy':'copies'}</option>)}</select></Field>
        <Field label="Delivery method" required><select data-testid="select-delivery-method" value={draft.deliveryMethod} onChange={e=>set('deliveryMethod',e.target.value)}><option value="digital">Digital delivery</option><option value="courier">Courier delivery</option></select></Field>
        {draft.deliveryMethod==='courier'&&<><Field label="Delivery region" required><select data-testid="select-delivery-region" value={draft.deliveryRegion} onChange={e=>set('deliveryRegion',e.target.value)} disabled={rates.isLoading||rates.isError}><option value="">{rates.isLoading?'Loading active regions…':'Choose an active delivery region'}</option>{(rates.data??[]).map(rate=><option value={rate.regionKey} key={rate.regionKey}>{rate.regionName} · {currency(rate.feeGhs)} · {rate.expectedDaysMin===null||rate.expectedDaysMax===null?'Turnaround not configured':`${rate.expectedDaysMin}–${rate.expectedDaysMax} days`}</option>)}</select>{rates.isError?<button type="button" className="field-hint retry-inline" onClick={()=>rates.refetch()}>Delivery regions could not load. Try again.</button>:!rates.isLoading&&!rates.data?.length?<small className="field-hint">No active courier regions are currently available.</small>:<small className="field-hint">Only regions currently enabled by the university are shown.</small>}</Field><Field label="Recipient name"><input data-testid="input-recipient-name" value={draft.recipientName} onChange={e=>set('recipientName',e.target.value)} placeholder="Person receiving the parcel"/></Field><Field label="Recipient phone"><input data-testid="input-recipient-phone" value={draft.recipientPhone} onChange={e=>set('recipientPhone',e.target.value)} placeholder="+233 …"/></Field><Field label="Delivery city"><input data-testid="input-delivery-city" value={draft.deliveryCity} onChange={e=>set('deliveryCity',e.target.value)} placeholder="City or town"/></Field><Field label="Full street address" required wide><textarea data-testid="input-delivery-address" value={draft.deliveryAddress} onChange={e=>set('deliveryAddress',e.target.value)} rows={2} placeholder="House number, street, digital address"/></Field></>}
      </div></section>}
      {step===2&&<section className="panel form-panel review-panel"><div className="form-section-head"><span className="form-step">03</span><div><h2>Review your request</h2><p>Check the details before creating your request.</p></div></div><div className="review-block"><span>Student</span><b>{draft.studentName||'—'}</b><small>{draft.studentIndex} · {draft.programme}</small></div><div className="review-block"><span>Transcript</span><b>{title(draft.transcriptType)} · {draft.copyCount} {draft.copyCount===1?'copy':'copies'}</b><small>{title(draft.deliveryMethod)} delivery {draft.deliveryRegion?`· ${draft.deliveryRegion}`:''}</small></div><div className="review-block"><span>Contact</span><b>{draft.phone}</b><small>{draft.reason}</small></div><div className="review-private"><LockKeyhole size={17}/> Your uploaded identity document is private and only shared with authorized university staff.</div></section>}
      {error&&<div className="form-error" role="alert"><CircleHelp size={17}/>{error}</div>}
      <div className="wizard-actions">{step>0&&<button type="button" className="button button-soft" onClick={()=>setStep(s=>s-1)} data-testid="button-wizard-previous"><ArrowLeft size={15}/> Previous</button>}{step<2?<button type="button" className="button button-primary" onClick={next} data-testid="button-wizard-next">Continue <ArrowRight size={16}/></button>:<button type="submit" className="button button-primary" disabled={create.isPending||!quote.data} data-testid="button-submit-request">{create.isPending?'Submitting…':'Create request'} <Check size={16}/></button>}</div>
    </div><aside className="wizard-aside"><div className="quote-card"><div className="quote-head"><span><WalletCards size={17}/></span><div><b>Your estimate</b><small>University-calculated quote</small></div></div>{quote.isLoading?<div className="skeleton quote-skeleton"/>:quote.isError?<InlineError retry={()=>quote.refetch()}/>:quote.data?<><div className="quote-line"><span>Transcript service</span><b>{currency(quote.data.serviceFeeGhs)}</b></div><div className="quote-line"><span>Delivery</span><b>{currency(quote.data.deliveryFeeGhs)}</b></div><div className="quote-total"><span>Total due</span><b>{currency(quote.data.totalGhs)}</b></div><div className="quote-currency">GHS · Ghana cedis</div></>:<div className="quote-placeholder">Select transcript and delivery details to see your quote.</div>}</div><div className="aside-note"><ShieldCheck size={18}/><div><b>Secure submission</b><p>Your uploaded files are stored privately. The tracking code is visible only in your signed-in portal.</p></div></div><div className="aside-note"><Clock3 size={18}/><div><b>University processing</b><p>Estimated working days begin after payment and verification.</p></div></div></aside></form>
  </main></PortalFrame>;
}
function Field({label,required,wide,children}:{label:string;required?:boolean;wide?:boolean;children:ReactNode}) { return <label className={`field ${wide?'field-wide':''}`}><span>{label}{required&&<i> *</i>}</span>{children}</label>; }
function UploadField({label,path,busy,onFile,testId,accept='.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg'}:{label:string;path:string;busy:boolean;onFile:(f:File)=>void;testId:string;accept?:string}) {
  return <label className={`upload-field ${path?'uploaded':''}`}><input type="file" accept={accept} data-testid={testId} onChange={e=>e.target.files?.[0]&&onFile(e.target.files[0])}/><span className="upload-icon">{path?<CheckCircle2/>:<UploadCloud/>}</span><span className="upload-text"><b>{path?'Document uploaded':busy?'Uploading securely…':label}</b><small>{path?'Your private file is ready':accept.includes('.pdf,.png')?'PDF, JPG or PNG · up to 10 MB':'PDF only · up to 10 MB'}</small></span>{!busy&&!path&&<span className="upload-cta">Browse</span>}{busy&&<span className="tiny-loader"/>}</label>;
}
function triggerBlobDownload(blob:Blob,filename:string) {
  const url=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=url;anchor.download=filename;anchor.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function TrackingPage({id}:{id:string}) {
  const request=useGetTranscriptRequest(id,{query:{queryKey:getGetTranscriptRequestQueryKey(id),enabled:!!id}});
  const timeline=useGetRequestTimeline(id,{query:{queryKey:getGetRequestTimelineQueryKey(id),enabled:!!id}});
  const checkout=useStartRequestCheckout();const cancel=useCancelTranscriptRequest();const qc=useQueryClient();const [checkoutError,setCheckoutError]=useState('');
  const transcriptPath=request.data?.transcriptObjectPath?.replace(/^\/objects\//,'')??'';
  const transcriptFile=useGetPrivateDocument(transcriptPath,{query:{queryKey:getGetPrivateDocumentQueryKey(transcriptPath),enabled:!!transcriptPath&&request.data?.status===RequestStatus.completed&&request.data?.deliveryMethod===DeliveryMethod.digital}});
  if(request.isLoading)return <PortalFrame><LoadingPage/></PortalFrame>;
  if(request.isError||!request.data)return <PortalFrame><ErrorPage retry={()=>request.refetch()}/></PortalFrame>;
  const r=request.data;
  async function downloadTranscript(){setCheckoutError('');const result=await transcriptFile.refetch();if(result.data instanceof Blob)triggerBlobDownload(result.data,`${r.trackingCode}-transcript.pdf`);else setCheckoutError(result.error instanceof Error?result.error.message:'The completed transcript could not be downloaded.');}
  async function pay(){setCheckoutError('');try{const session=await checkout.mutateAsync({orderId:r.id});window.location.assign(session.checkoutUrl);}catch(e){setCheckoutError(e instanceof Error?e.message:'Checkout could not be started.');}}
  async function cancelUnpaid(){if(!window.confirm('Cancel this unpaid transcript request? This cannot be undone.'))return;setCheckoutError('');try{await cancel.mutateAsync({orderId:r.id});await qc.invalidateQueries({queryKey:getGetTranscriptRequestQueryKey(r.id)});await qc.invalidateQueries({queryKey:getGetRequestTimelineQueryKey(r.id)});await qc.invalidateQueries({queryKey:getListMyRequestsQueryKey()});await qc.invalidateQueries({queryKey:getGetDashboardSummaryQueryKey()});}catch(e){setCheckoutError(e instanceof Error?e.message:'This request could not be cancelled.');}}
  const steps=['paid','verifying','processing',r.deliveryMethod==='courier'?'dispatched':'collected','completed'];
  return <PortalFrame><main className="page-content"><Link href="/app" className="back-link" data-testid="link-tracking-back"><ArrowLeft size={15}/> Back to overview</Link><PageHeading eyebrow="REQUEST TRACKING" heading={title(r.transcriptType)+' transcript'} sub={<span className="tracking-sub">Tracking code <b>{r.trackingCode}</b> · Submitted {date(r.createdAt)}</span>} action={<Status value={r.status}/>}/>
    {r.status==='awaiting_payment'&&<div className="payment-banner"><WalletCards size={21}/><div><b>Payment is the next step</b><span>Complete checkout to send your request to university staff.</span></div><button className="button button-primary" onClick={pay} disabled={checkout.isPending||cancel.isPending} data-testid="button-pay-request">{checkout.isPending?'Opening checkout…':`Pay ${currency(r.totalGhs)}`} <ArrowRight size={15}/></button><button className="button button-soft" onClick={cancelUnpaid} disabled={checkout.isPending||cancel.isPending} data-testid="button-cancel-request">{cancel.isPending?'Cancelling…':'Cancel request'}</button></div>}
    {r.status==='issue'&&<div className="issue-banner"><CircleHelp size={20}/><div><b>We need a little more from you</b><span>{r.issueReason||'Please contact the university service desk for next steps.'}</span></div></div>}
     {checkoutError&&<div className="form-error">{checkoutError}</div>}
     {r.status===RequestStatus.completed&&r.deliveryMethod===DeliveryMethod.digital&&r.transcriptObjectPath&&<button className="button button-primary transcript-download" onClick={downloadTranscript} disabled={transcriptFile.isFetching} data-testid="button-download-transcript">{transcriptFile.isFetching?'Preparing secure download…':'Download completed transcript'} <ArrowUpRight size={15}/></button>}
    <div className="tracking-grid"><section className="panel timeline-panel"><div className="panel-heading"><div><div className="eyebrow eyebrow-dark">UNIVERSITY WORKFLOW</div><h2>Progress & updates</h2></div><span className="audit-label"><ShieldCheck size={14}/> Auditable timeline</span></div>
      {timeline.isLoading?<div className="timeline-skeleton"><i/><i/><i/></div>:timeline.isError?<InlineError retry={()=>timeline.refetch()}/>:timeline.data?.length?<div className="timeline">{timeline.data.map((entry,i)=><div className={`timeline-entry ${i===timeline.data!.length-1?'latest':''}`} key={entry.id} data-testid={`timeline-entry-${entry.id}`}><span className="timeline-dot">{i===timeline.data!.length-1?<Check size={13}/>:null}</span><div><div className="timeline-title">{entry.previousStatus===null?'Request submitted':title(entry.status)}<span>{title(entry.actorRole)}</span></div>{entry.previousStatus!==null&&<div className="timeline-transition">{title(entry.previousStatus)} <ArrowRight size={11}/> {title(entry.status)}</div>}{entry.note&&<p>{entry.note}</p>}<small>{new Date(entry.createdAt).toLocaleString('en-GH',{dateStyle:'medium',timeStyle:'short'})}</small></div></div>)}</div>:<div className="quote-placeholder">Workflow updates will appear here.</div>}
    </section><aside className="panel details-panel"><div className="eyebrow eyebrow-dark">REQUEST SUMMARY</div><h2>At a glance</h2><Detail label="Student" value={r.studentName}/><Detail label="Index number" value={r.studentIndex}/><Detail label="Programme" value={r.programme}/><Detail label="Copies" value={String(r.copyCount)}/><Detail label="Delivery" value={title(r.deliveryMethod)}/><div className="detail-divider"/><Detail label="Service fee" value={currency(r.serviceFeeGhs)}/><Detail label="Delivery fee" value={currency(r.deliveryFeeGhs)}/><Detail label="Total" value={currency(r.totalGhs)} bold/><p className="private-reminder"><LockKeyhole size={14}/> Your submitted documents are not shown here.</p></aside></div>
  </main></PortalFrame>;
}
function Detail({label,value,bold=false}:{label:string;value:string;bold?:boolean}) { return <div className={`detail-row ${bold?'detail-bold':''}`}><span>{label}</span><b>{value}</b></div>; }
function HostQueue() {
  const [search,setSearch]=useState('');const [status,setStatus]=useState<RequestStatus|''>('');const q=useListHostQueue({search:search||undefined,status:status||undefined});const [active,setActive]=useState<TranscriptRequest|null>(null);
  return <PortalFrame><main className="page-content"><PageHeading eyebrow="AUTHORIZED HOST WORKSPACE" heading="Request queue." sub="Review paid requests, record decisions, and keep the workflow moving."/>
    <div className="queue-tools"><label className="search-field"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search tracking code, index or name" data-testid="input-queue-search"/></label><label className="filter-select"><span>Status</span><select value={status} onChange={e=>setStatus(e.target.value as RequestStatus|'')} data-testid="select-queue-status"><option value="">All statuses</option>{Object.values(RequestStatus).filter(s=>s!=='awaiting_payment').map(s=><option key={s} value={s}>{title(s)}</option>)}</select><ChevronDown size={15}/></label></div>
    <section className="panel queue-panel"><div className="queue-head"><span>REQUEST</span><span>STUDENT</span><span>SUBMITTED</span><span>STATUS</span><span></span></div>
      {q.isLoading?<div className="queue-loading">{[1,2,3].map(n=><div className="skeleton queue-skeleton-row" key={n}/>)}</div>:q.isError?<InlineError retry={()=>q.refetch()}/>:q.data?.length?<div className="queue-list">{q.data.map(r=><div className="queue-row" key={r.id} data-testid={`queue-row-${r.id}`}><div><b>{r.trackingCode}</b><small>{title(r.transcriptType)} · {r.copyCount} copies</small></div><div><b>{r.studentName}</b><small>{r.studentIndex}</small></div><span>{date(r.createdAt)}</span><Status value={r.status}/><button className="button button-quiet" onClick={()=>setActive(r)} data-testid={`button-review-${r.id}`}>Review <ArrowRight size={14}/></button></div>)}</div>:<div className="empty-compact"><span className="empty-icon"><FileCheck2/></span><h3>Queue is clear</h3><p>There are no paid transcript requests matching these filters.</p><button className="button button-soft" onClick={()=>{setSearch('');setStatus('');}} data-testid="button-clear-filters">Clear filters <X size={15}/></button></div>}
    </section>
    {active&&<QueueReview request={active} onClose={()=>setActive(null)}/>}
  </main></PortalFrame>;
}
function QueueReview({request:r,onClose}:{request:TranscriptRequest;onClose:()=>void}) {
  const update=useUpdateRequestStatus();const requestUpload=useRequestUploadUrl();const qc=useQueryClient();const summary=useGetDashboardSummary();const timeline=useGetRequestTimeline(r.id);
  const [next,setNext]=useState<RequestStatus|''>('');const [note,setNote]=useState('');const [courier,setCourier]=useState(r.courierName||'');const [tracking,setTracking]=useState(r.courierTrackingNumber||'');const [transcriptPath,setTranscriptPath]=useState(r.transcriptObjectPath||'');const [uploading,setUploading]=useState(false);const [error,setError]=useState('');
  const privatePath=r.identityObjectPath.replace(/^\/objects\//,'');
  const file=useGetPrivateDocument(privatePath,{query:{queryKey:getGetPrivateDocumentQueryKey(privatePath),enabled:false}});
  const supportingPath=r.supportingObjectPath?.replace(/^\/objects\//,'')??'';
  const supportingFile=useGetPrivateDocument(supportingPath,{query:{queryKey:getGetPrivateDocumentQueryKey(supportingPath),enabled:false}});
  const lastEvent=timeline.data?.at(-1);const previous=lastEvent?.status===RequestStatus.issue?lastEvent.previousStatus??undefined:undefined;
  const options=nextStatuses(r,previous,summary.data?.role==='admin');
  async function download(){const result=await file.refetch();if(result.data instanceof Blob)triggerBlobDownload(result.data,`${r.trackingCode}-identity-document`);else setError(result.error instanceof Error?result.error.message:'The identity document could not be opened.');}
  async function downloadSupporting(){const result=await supportingFile.refetch();if(result.data instanceof Blob)triggerBlobDownload(result.data,`${r.trackingCode}-supporting-document`);else setError(result.error instanceof Error?result.error.message:'The supporting document could not be opened.');}
  async function uploadTranscript(uploaded:File){
    if(uploaded.size>10*1024*1024||(!uploaded.type.toLowerCase().includes('pdf')&&!uploaded.name.toLowerCase().endsWith('.pdf'))){setError('Choose a PDF file up to 10 MB.');return;}
    setUploading(true);setError('');
    try{
      const upload=await requestUpload.mutateAsync({data:{name:uploaded.name,size:uploaded.size,contentType:'application/pdf',documentType:UploadUrlInputDocumentType.transcript_scan}});
      const response=await fetch(upload.uploadURL,{method:'PUT',headers:{'Content-Type':'application/pdf'},body:uploaded});
      if(!response.ok)throw new Error('The transcript file could not be uploaded.');
      setTranscriptPath(upload.objectPath);
    }catch(e){setError(e instanceof Error?e.message:'Transcript upload failed.');}
    finally{setUploading(false);}
  }
  async function save(e:FormEvent){
    e.preventDefault();if(!next)return;
    if(next===RequestStatus.issue&&!note.trim()){setError('A note is required when placing a request on hold for an issue.');return;}
    if(next===RequestStatus.completed&&r.deliveryMethod===DeliveryMethod.digital&&!transcriptPath){setError('Upload the completed transcript PDF before marking digital delivery complete.');return;}
    setError('');
    try{
      await update.mutateAsync({orderId:r.id,data:{status:next,note:note.trim()||null,courierName:courier||null,courierTrackingNumber:tracking||null,transcriptObjectPath:transcriptPath||null}});
      await qc.invalidateQueries({queryKey:getListHostQueueQueryKey()});await qc.invalidateQueries({queryKey:getGetDashboardSummaryQueryKey()});await qc.invalidateQueries({queryKey:getGetTranscriptRequestQueryKey(r.id)});await qc.invalidateQueries({queryKey:getGetRequestTimelineQueryKey(r.id)});onClose();
    }catch(e){setError(e instanceof Error?e.message:'Status update failed.');}
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={e=>e.target===e.currentTarget&&onClose()}>
    <section className="review-modal" role="dialog" aria-modal="true" aria-label="Review transcript request">
      <header><div><div className="eyebrow eyebrow-dark">REQUEST REVIEW</div><h2>{r.trackingCode}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close review"><X/></button></header>
      <div className="review-modal-scroll">
        <div className="review-status"><Status value={r.status}/><span>Received {date(r.createdAt)}</span></div>
        <div className="detail-row"><span>Student</span><b>{r.studentName}</b></div><div className="detail-row"><span>Index number</span><b>{r.studentIndex}</b></div><div className="detail-row"><span>Programme</span><b>{r.programme}</b></div><div className="detail-row"><span>Category</span><b>{title(r.studentCategory)}</b></div><div className="detail-row"><span>Reason</span><b className="wrap-value">{r.reason}</b></div><div className="detail-row"><span>Total paid</span><b>{currency(r.totalGhs)}</b></div>
        <div className="private-file-row"><div><FileLock2 size={18}/><span><b>Identity document</b><small>Private, authorized access only</small></span></div><button className="button button-soft" onClick={download} disabled={file.isFetching} data-testid="button-private-document">{file.isFetching?'Loading…':'Open securely'} <ArrowUpRight size={14}/></button></div>
        {supportingPath&&<div className="private-file-row"><div><FileLock2 size={18}/><span><b>Supporting document</b><small>Private, authorized access only</small></span></div><button className="button button-soft" onClick={downloadSupporting} disabled={supportingFile.isFetching} data-testid="button-supporting-document">{supportingFile.isFetching?'Loading…':'Open securely'} <ArrowUpRight size={14}/></button></div>}
        <form className="status-form" onSubmit={save}>
          <h3>Record a workflow update</h3>
          {options.length?<Field label="Move request to" required><select value={next} onChange={e=>setNext(e.target.value as RequestStatus|'')} data-testid="select-next-status"><option value="">Choose next status</option>{options.map(s=><option key={s} value={s}>{title(s)}</option>)}</select></Field>:<p className="field-hint">No further workflow transitions are available from this status.</p>}
          {next===RequestStatus.completed&&r.deliveryMethod===DeliveryMethod.digital&&<Field label="Completed transcript PDF" required wide><UploadField label="Upload completed transcript" path={transcriptPath} busy={uploading} onFile={uploadTranscript} testId="input-completed-transcript" accept=".pdf,application/pdf"/></Field>}
          <Field label={next===RequestStatus.issue?'Issue note (required)':'Audit note'}><textarea value={note} onChange={e=>setNote(e.target.value)} rows={3} maxLength={2000} required={next===RequestStatus.issue} placeholder="Add a clear note for the request timeline" data-testid="input-status-note"/></Field>
          {r.deliveryMethod===DeliveryMethod.courier&&(next===RequestStatus.dispatched||next===RequestStatus.completed)&&<div className="field-grid"><Field label="Courier" required={next===RequestStatus.dispatched}><input value={courier} onChange={e=>setCourier(e.target.value)} placeholder="Courier provider" data-testid="input-courier-name"/></Field><Field label="Courier tracking number" required={next===RequestStatus.dispatched}><input value={tracking} onChange={e=>setTracking(e.target.value)} placeholder="Tracking reference" data-testid="input-courier-tracking"/></Field></div>}
          {error&&<div className="form-error" role="alert">{error}</div>}
          <button className="button button-primary full-button" disabled={!next||update.isPending||uploading||!options.length} data-testid="button-save-status">{update.isPending?'Saving to audit trail…':'Save workflow update'} <Check size={15}/></button>
        </form>
      </div>
    </section>
  </div>;
}
function AdminPricing() {
  const pricing=useGetAdminPricing();const staffAccounts=useListStaffAccounts();const updateService=useUpdateServicePricing();const updateRate=useUpdateDeliveryRate();const createRate=useCreateDeliveryRate();const assign=useAssignStaffRole();const updateStaff=useUpdateStaffRole();const qc=useQueryClient();const [notice,setNotice]=useState('');const [email,setEmail]=useState('');const [staffRole,setStaffRole]=useState<typeof AccountRole.host|typeof AccountRole.admin>(AccountRole.host);
  async function saveService(type:string,form:FormEvent<HTMLFormElement>){form.preventDefault();const d=new FormData(form.currentTarget);try{await updateService.mutateAsync({transcriptType:type as TranscriptTypeValue,data:{priceGhs:Number(d.get('price')),expectedDaysMin:Number(d.get('min')),expectedDaysMax:Number(d.get('max')),active:d.get('active')==='on'}});await qc.invalidateQueries({queryKey:getGetAdminPricingQueryKey()});await qc.invalidateQueries({queryKey:getListTranscriptServicesQueryKey()});setNotice('Service pricing saved.');}catch(e){setNotice(e instanceof Error?e.message:'Price update failed.');}}
  async function saveRate(regionKey:string,form:FormEvent<HTMLFormElement>){form.preventDefault();const d=new FormData(form.currentTarget);try{await updateRate.mutateAsync({regionKey,data:{regionName:String(d.get('name')),feeGhs:Number(d.get('fee')),expectedDaysMin:Number(d.get('min')),expectedDaysMax:Number(d.get('max')),active:d.get('active')==='on'}});await qc.invalidateQueries({queryKey:getGetAdminPricingQueryKey()});setNotice('Delivery rate saved.');}catch(e){setNotice(e instanceof Error?e.message:'Delivery rate update failed.');}}
  async function addRate(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget;const d=new FormData(form);try{await createRate.mutateAsync({data:{regionKey:String(d.get('regionKey')).trim(),regionName:String(d.get('regionName')).trim(),feeGhs:Number(d.get('fee')),expectedDaysMin:Number(d.get('min')),expectedDaysMax:Number(d.get('max')),active:d.get('active')==='on'}});await qc.invalidateQueries({queryKey:getGetAdminPricingQueryKey()});form.reset();setNotice('Delivery region added.');}catch(err){setNotice(err instanceof Error?err.message:'Delivery region could not be added.');}}
  async function grantStaff(e:FormEvent){e.preventDefault();try{await assign.mutateAsync({data:{email,role:staffRole}});setEmail('');await qc.invalidateQueries({queryKey:getListStaffAccountsQueryKey()});setNotice(staffRole===AccountRole.host?'Host access assigned. This replaces the previous designated host.':'Administrator access updated.');}catch(err){setNotice(err instanceof Error?err.message:'Staff role could not be assigned.');}}
  async function saveStaffRole(clerkUserId:string,role:string){try{await updateStaff.mutateAsync({clerkUserId,data:{role:role as typeof AccountRole.applicant|typeof AccountRole.host|typeof AccountRole.admin}});await qc.invalidateQueries({queryKey:getListStaffAccountsQueryKey()});setNotice(role===AccountRole.applicant?'Staff access removed. The account remains an applicant.':role===AccountRole.host?'Host access transferred. The previous host no longer has staff access.':'Staff role updated.');}catch(err){setNotice(err instanceof Error?err.message:'Staff role could not be updated.');}}
  if(pricing.isLoading||staffAccounts.isLoading)return <PortalFrame><LoadingPage/></PortalFrame>;
  if(pricing.isError)return <PortalFrame><ErrorPage retry={()=>pricing.refetch()}/></PortalFrame>;
  if(staffAccounts.isError)return <PortalFrame><ErrorPage retry={()=>staffAccounts.refetch()}/></PortalFrame>;
  return <PortalFrame><main className="page-content"><PageHeading eyebrow="ADMINISTRATOR · SERVICE CONFIGURATION" heading="Fees & delivery." sub="Maintain the university's published transcript pricing and delivery estimates."/>
    {notice&&<div className="notice-strip"><CheckCircle2 size={16}/>{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss notice"><X size={15}/></button></div>}
    <section className="panel pricing-panel"><div className="panel-heading"><div><div className="eyebrow eyebrow-dark">TRANSCRIPT SERVICES</div><h2>Service pricing</h2></div><span className="count-chip">{pricing.data?.services.length??0} services</span></div><div className="pricing-list">{pricing.data?.services.map(service=><form className="pricing-row" key={service.type} onSubmit={e=>saveService(service.type,e)} data-testid={`pricing-service-${service.type}`}><div className="pricing-name"><b>{service.name}</b><small>{service.priceGhs===null||service.expectedDaysMin===null||service.expectedDaysMax===null?'Pricing or turnaround not configured':`${currency(service.priceGhs)} · ${service.expectedDaysMin}–${service.expectedDaysMax} working days`}</small><code>{service.type}</code></div><label className="mini-field">Price (GHS)<input name="price" type="number" min="0" step="0.01" defaultValue={service.priceGhs??''} placeholder="Not configured" required/></label><label className="mini-field">Min days<input name="min" type="number" min="1" defaultValue={service.expectedDaysMin??''} placeholder="Not set" required/></label><label className="mini-field">Max days<input name="max" type="number" min="1" defaultValue={service.expectedDaysMax??''} placeholder="Not set" required/></label><label className="active-check"><input name="active" type="checkbox" defaultChecked={service.active}/> Active</label><button className="button button-soft" disabled={updateService.isPending} data-testid={`button-save-service-${service.type}`}>Save</button></form>)}</div></section>
    <section className="panel pricing-panel delivery-pricing"><div className="panel-heading"><div><div className="eyebrow eyebrow-dark">COURIER SERVICE</div><h2>Delivery rates</h2></div></div><div className="pricing-list">{pricing.data?.deliveryRates.map(rate=><form className="pricing-row" key={rate.regionKey} onSubmit={e=>saveRate(rate.regionKey,e)} data-testid={`pricing-rate-${rate.regionKey}`}><div className="pricing-name"><b>{rate.regionName}</b><small>Region key · {rate.regionKey}</small></div><label className="mini-field">Region name<input name="name" defaultValue={rate.regionName} required/></label><label className="mini-field">Fee (GHS)<input name="fee" type="number" min="0" step="0.01" defaultValue={rate.feeGhs} required/></label><label className="mini-field">Min days<input name="min" type="number" min="1" defaultValue={rate.expectedDaysMin??''} placeholder="Not set" required/></label><label className="mini-field">Max days<input name="max" type="number" min="1" defaultValue={rate.expectedDaysMax??''} placeholder="Not set" required/></label><label className="active-check"><input name="active" type="checkbox" defaultChecked={rate.active}/> Active</label><button className="button button-soft" disabled={updateRate.isPending} data-testid={`button-save-rate-${rate.regionKey}`}>Save</button></form>)}</div>
      <form className="new-rate-form" onSubmit={addRate} data-testid="form-add-delivery-region"><h3>Add delivery region</h3><div className="new-rate-fields"><label className="mini-field">Region key<input name="regionKey" minLength={2} maxLength={80} required placeholder="e.g. western-north"/></label><label className="mini-field">Region name<input name="regionName" minLength={2} maxLength={80} required placeholder="Region name"/></label><label className="mini-field">Fee (GHS)<input name="fee" type="number" min="0" step="0.01" required placeholder="0.00"/></label><label className="mini-field">Min days<input name="min" type="number" min="1" required placeholder="1"/></label><label className="mini-field">Max days<input name="max" type="number" min="1" required placeholder="3"/></label><label className="active-check"><input name="active" type="checkbox" defaultChecked/> Active</label><button className="button button-primary" disabled={createRate.isPending} data-testid="button-add-delivery-region">{createRate.isPending?'Adding…':'Add region'} <ArrowRight size={14}/></button></div></form>
    </section>
     <section className="host-access"><div><div className="eyebrow">AUTHORIZED STAFF</div><h2>Staff access</h2><p>Assign the single transcript host or grant administrator access to a registered account.</p></div><form onSubmit={grantStaff}><label className="field"><span>Registered staff email</span><input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="university staff email" data-testid="input-host-email"/></label><label className="field"><span>Access role</span><select value={staffRole} onChange={e=>setStaffRole(e.target.value as typeof AccountRole.host|typeof AccountRole.admin)}><option value={AccountRole.host}>Designated host</option><option value={AccountRole.admin}>Administrator</option></select></label><button className="button button-gold" disabled={assign.isPending} data-testid="button-grant-host">{assign.isPending?'Updating…':`Grant ${staffRole==='admin'?'administrator':'host'} access`} <ArrowRight size={15}/></button></form></section>
     <section className="panel pricing-panel staff-accounts-panel"><div className="panel-heading"><div><div className="eyebrow eyebrow-dark">CURRENT ASSIGNMENTS</div><h2>Manage staff roles</h2></div><span className="count-chip">{staffAccounts.data?.length??0} staff</span></div><p className="field-hint">Only one designated host can be active. Promoting a new host transfers access from the current host. The last administrator cannot be removed.</p><div className="pricing-list">{staffAccounts.data?.length?staffAccounts.data.map(account=><form className="pricing-row staff-role-row" key={account.clerkUserId} onSubmit={e=>{e.preventDefault();const role=String(new FormData(e.currentTarget).get('role'));void saveStaffRole(account.clerkUserId,role);}} data-testid={`staff-account-${account.clerkUserId}`}><div className="pricing-name"><b>{account.email??'Staff email unavailable'}</b><small>Current role · {account.role==='admin'?'Administrator':'Designated host'}</small></div><label className="mini-field">Access role<select name="role" defaultValue={account.role}><option value={AccountRole.applicant}>Applicant · remove staff access</option><option value={AccountRole.host}>Designated host</option><option value={AccountRole.admin}>Administrator</option></select></label><button className="button button-soft" disabled={updateStaff.isPending} data-testid={`button-save-staff-role-${account.clerkUserId}`}>{updateStaff.isPending?'Saving…':'Save role'}</button></form>):<div className="empty-compact"><h3>No staff roles assigned yet</h3><p>Assign access to a registered university account above.</p></div>}</div></section>
  </main></PortalFrame>;
}
function AuthScreen({signup}:{signup:boolean}) { return <main className="auth-screen"><div className="auth-aside"><Brand light/><div><div className="eyebrow">TAKORADI TECHNICAL UNIVERSITY</div><h1>Your records.<br/><em>In trusted hands.</em></h1><p>Securely request official transcripts and keep track of every university-side update.</p><div className="auth-assurance"><ShieldCheck size={18}/> Private, auditable academic services</div></div><span className="auth-aside-foot">ACADEMIC SERVICES · TTU</span></div><div className="auth-panel"><Link href="/" className="auth-back" data-testid="link-auth-home"><ArrowLeft size={15}/> Back to TTU services</Link>{signup?<SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} appearance={clerkAppearance}/>:<SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} appearance={clerkAppearance}/>}</div></main>; }

function ClerkQueryClientCacheInvalidator() {
  const {addListener}=useClerk();const qc=useQueryClient();const previous=useRef<string|null|undefined>(undefined);
  useEffect(()=>{const unsubscribe=addListener(({user})=>{const id=user?.id??null;if(previous.current!==undefined&&previous.current!==id)qc.clear();previous.current=id;});return unsubscribe;},[addListener,qc]);
  return null;
}

function Router() {
  return <RoutedErrorBoundary><Switch>
    <Route path="/" component={SignedInHome}/>
    <Route path="/sign-in/*?" component={()=> <AuthScreen signup={false}/>}/>
    <Route path="/sign-up/*?" component={()=> <AuthScreen signup/>}/>
    <Route path="/app" component={()=> <Protected role="applicant"><ApplicantHome/></Protected>}/>
    <Route path="/app/requests/new" component={()=> <Protected role="applicant"><RequestWizard/></Protected>}/>
    <Route path="/app/requests/:id">{params=><Protected role="applicant"><TrackingPage id={params.id}/></Protected>}</Route>
    <Route path="/staff/queue" component={()=> <Protected roles={['host','admin']}><HostQueue/></Protected>}/>
    <Route path="/admin/pricing" component={()=> <Protected role="admin"><AdminPricing/></Protected>}/>
    <Route component={NotFound}/>
  </Switch></RoutedErrorBoundary>;
}
function ClerkRouterProvider() {
  const [,setLocation]=useLocation();
  return <ClerkProvider publishableKey={clerkPubKey} proxyUrl={clerkProxyUrl} appearance={clerkAppearance} signInUrl={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} localization={{signIn:{start:{title:'Welcome back',subtitle:'Sign in to access your transcript request portal'}},signUp:{start:{title:'Create your account',subtitle:'Request and track university services securely'}}}} routerPush={to=>setLocation(stripBase(to))} routerReplace={to=>setLocation(stripBase(to),{replace:true})}><QueryClientProvider client={queryClient}><ClerkQueryClientCacheInvalidator/><Router/></QueryClientProvider></ClerkProvider>;
}
function App() {
  return <TooltipProvider><WouterRouter base={basePath}><ClerkRouterProvider/></WouterRouter><Toaster/></TooltipProvider>;
}
export default App;
