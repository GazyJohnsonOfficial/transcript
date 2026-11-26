import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ClerkProvider, Show, SignIn, SignUp, useClerk, useUser } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { shadcn } from '@clerk/themes';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  AccountRole, ApplicantStatus, DeliveryMethod, EducationStatus, RequestStatus, StudentCategory,
  TranscriptType, UploadUrlInputDocumentType,
} from '@workspace/api-client-react';
import {
  getGetAdminPricingQueryKey, getGetDashboardSummaryQueryKey, getGetPrivateDocumentQueryKey, getGetRequestQuoteQueryKey, getGetRequestTimelineQueryKey, getVerifyPaymentQueryKey,
  getGetTranscriptRequestQueryKey, getListStaffQueueQueryKey, getListMyRequestsQueryKey,
  getListStaffAccountsQueryKey,
  getGetAdminDashboardQueryKey, getListTranscriptServicesQueryKey, useAdminCancelTranscriptRequest, useAssignStaffRole, useCancelTranscriptRequest, useCreateDeliveryRate, useCreateTranscriptRequest,
  useGetAdminDashboard, useGetAdminPricing, useGetDashboardSummary, useGetPrivateDocument, useGetRequestQuote,
  useGetRequestTimeline, useGetTranscriptRequest, useListStaffQueue,
  useListDeliveryRates, useListMyRequests, useListStaffAccounts, useListTranscriptServices, useRequestUploadUrl, useStartRequestCheckout,
  useRefundTranscriptRequest, useUpdateDeliveryRate, useUpdateRequestStatus, useUpdateServicePricing, useUpdateStaffRole, useVerifyPayment,
} from '@workspace/api-client-react';
import {
  Activity, AlertTriangle, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check,
  CheckCircle2, ChevronDown, CircleHelp, Clock3, FileCheck2, FileLock2, FileText,
  Download, GraduationCap, LockKeyhole, LogIn, LogOut, MapPin, Menu, RefreshCw, Search, ShieldCheck,
  Truck,
  UploadCloud, WalletCards, X,
} from 'lucide-react';
import { Link, Redirect, Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import type { TranscriptRequest, TranscriptService, TranscriptType as TranscriptTypeValue } from '@workspace/api-client-react';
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
  options: { logoPlacement: 'inside' as const, logoLinkUrl: basePath || '/', logoImageUrl: `${window.location.origin}${basePath}/scholarvault-blue.png` },
  variables: {
    colorPrimary: '#173b58', colorForeground: '#203342', colorMutedForeground: '#657783',
    colorDanger: '#a9443d', colorBackground: '#fffdf7', colorInput: '#fffdf7',
    colorInputForeground: '#203342', colorNeutral: '#d8d6c9', fontFamily: 'DM Sans',
    borderRadius: '0.8rem',
  },
  elements: {
    rootBox: 'w-full flex justify-center', cardBox: '!bg-transparent !rounded-none !w-full !max-w-full !overflow-visible !shadow-none',
    card: '!shadow-none !border-0 !bg-transparent !rounded-none', footer: '!shadow-none !border-0 !bg-transparent !rounded-none',
    headerTitle: 'text-[#203342] font-bold', headerSubtitle: 'text-[#657783]', socialButtonsBlockButtonText: 'text-[#203342]',
    formFieldLabel: 'text-[#31495a] font-semibold', footerActionLink: 'text-[#173b58] font-semibold whitespace-nowrap',
    footerActionText: 'text-[#657783] whitespace-nowrap', dividerText: 'text-[#657783]', identityPreviewEditButton: 'text-[#173b58]',
    formFieldSuccessText: 'text-[#246d58]', alertText: 'text-[#203342]', logoBox: 'mb-2', logoImage: 'max-h-11',
    socialButtonsBlockButton: '!border-[#d8d6c9] !bg-[#fffdf7] !text-[#203342] !opacity-100 hover:bg-[#f2efe4]', formButtonPrimary: 'bg-[#173b58] hover:bg-[#245474] !text-[#fffdf7]',
    formFieldInput: 'bg-[#fffdf7] border-[#d8d6c9] text-[#203342]', footerAction: 'border-t border-[#e6e2d5] flex items-center justify-center gap-1 whitespace-nowrap',
    dividerLine: 'bg-[#d8d6c9]', alert: 'border-[#e2b5a9]', otpCodeFieldInput: 'border-[#d8d6c9]',
    formFieldRow: 'mb-4', main: 'gap-4',
  },
};

const currency = (amount?: number | null) => new Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS', minimumFractionDigits: 2 }).format(amount ?? 0);
const title = (value?: string | null) => (value ?? '').replaceAll('_', ' ').replace(/\b\w/g, (s) => s.toUpperCase());
const recordTypeLabel = (value: TranscriptTypeValue) => ({
  academic: 'Academic transcript',
  english_proficiency: 'Language proficiency letter',
  foreign_transcript: 'Foreign academic transcript',
  attestation: 'Attestation',
})[value];
const publicServiceOrder: TranscriptTypeValue[] = [
  'academic',
  'english_proficiency',
  'attestation',
  'foreign_transcript',
];
const certificationTypeLabel = (value: string) => value.replaceAll('_', ' ').toUpperCase();
const educationStatusLabel = (value: string) => `${value.toUpperCase()} STUDENT`;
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

function requestStatusGuidance(
  status: RequestStatus,
  deliveryMethod: DeliveryMethod,
  expectedDaysMax: number | null,
) {
  const turnaround = expectedDaysMax
    ? `The estimated maximum is ${expectedDaysMax} working days from when processing begins.`
    : 'The university will provide an update if more information is needed.';
  switch (status) {
    case RequestStatus.awaiting_payment:
      return {
        heading: 'Payment is needed to begin',
        message: 'Complete the secure checkout below. Your request enters the university workflow after payment is confirmed.',
        nextStep: 'Action needed: complete payment.',
      };
    case RequestStatus.paid:
      return {
        heading: 'Payment received',
        message: 'Your request is in the university queue and is waiting for an initial review.',
        nextStep: 'Nothing needed right now. We will post updates to this timeline.',
      };
    case RequestStatus.verifying:
      return {
        heading: 'Your details are being checked',
        message: 'University staff are reviewing your request and the information you submitted.',
        nextStep: 'Nothing needed unless staff leave an issue note.',
      };
    case RequestStatus.processing:
      return {
        heading: 'Your request is being processed',
        message: turnaround,
        nextStep: 'No action is needed while the university prepares your record.',
      };
    case RequestStatus.collected:
      return deliveryMethod === DeliveryMethod.courier
        ? {
            heading: 'Your record is prepared',
            message: 'The request has been prepared and is awaiting courier dispatch.',
            nextStep: 'No action is needed. Courier details will appear here when available.',
          }
        : {
            heading: 'Your request is moving forward',
            message: 'The latest university workflow update is shown below.',
            nextStep: 'Check this page for the next update.',
          };
    case RequestStatus.dispatched:
      return {
        heading: 'Your record has been dispatched',
        message: 'The university has handed the request to the courier.',
        nextStep: 'Use the courier tracking details in the request summary if available.',
      };
    case RequestStatus.completed:
      return {
        heading: 'Your request is complete',
        message: deliveryMethod === DeliveryMethod.digital
          ? 'Your completed transcript is available for secure download below.'
          : 'The university has marked this request complete.',
        nextStep: 'No further action is needed.',
      };
    case RequestStatus.issue:
      return {
        heading: 'Your attention is needed',
        message: 'Read the issue note below for the information or correction requested by university staff.',
        nextStep: 'If you need help responding, contact the university service desk and include your tracking code.',
      };
    case RequestStatus.cancelled:
      return {
        heading: 'This request was cancelled',
        message: 'The request is no longer being processed.',
        nextStep: 'If you did not expect this, contact the university service desk with your tracking code.',
      };
    case RequestStatus.refunded:
      return {
        heading: 'This request was refunded',
        message: 'The request is no longer being processed.',
        nextStep: 'No further action is needed for this request.',
      };
  }
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}
function Brand({ light = false, footer = false }: { light?: boolean; footer?: boolean }) {
  return <Link href="/" className={`brand ${light ? 'brand-light' : ''} ${footer ? 'brand-footer' : ''}`} data-testid="link-brand-home">
    <img src={`${basePath}/${light ? 'scholarvault-white.png' : 'scholarvault-blue.png'}`} alt="ScholarVault" />
  </Link>;
}
function PublicNav() {
  const [isOpen, setIsOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('');

  useEffect(() => {
    const sectionIds = ['records', 'delivery', 'how-it-works', 'privacy', 'faqs'];
    const observers: IntersectionObserver[] = [];
    const sectionMap = new Map<string, number>();

    const updateActive = () => {
      let best = '';
      let bestRatio = 0;
      sectionMap.forEach((ratio, id) => {
        if (ratio > bestRatio) { bestRatio = ratio; best = id; }
      });
      setActiveSection(best);
    };

    sectionIds.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      const obs = new IntersectionObserver(
        (entries) => {
          entries.forEach((e) => sectionMap.set(id, e.intersectionRatio));
          updateActive();
        },
        { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1], rootMargin: '-10% 0px -10% 0px' },
      );
      obs.observe(el);
      observers.push(obs);
    });

    return () => observers.forEach((o) => o.disconnect());
  }, []);

  const navLink = (href: string, id: string, label: string) => (
    <a
      href={href}
      onClick={() => setIsOpen(false)}
      aria-current={activeSection === id ? 'location' : undefined}
      className={activeSection === id ? 'nav-link-active' : ''}
    >{label}</a>
  );

  return <header className={`public-nav${isOpen ? ' nav-open' : ''}`}>
    <Brand />
    <nav className="public-nav-links" aria-label="Main navigation">
      {navLink('#records', 'records', 'Request types')}
      {navLink('#how-it-works', 'how-it-works', 'How it works')}
      {navLink('#delivery', 'delivery', 'Delivery options')}
      {navLink('#privacy', 'privacy', 'Privacy & security')}
      {navLink('#faqs', 'faqs', 'FAQs')}
    </nav>
    <div className="nav-actions">
      <Link href="/sign-in" className="nav-signin" data-testid="link-sign-in"><LogIn size={16} /> Sign in</Link>
      <Link href="/sign-up" className="nav-create-account" data-testid="link-create-account">Create account <ArrowRight size={15}/></Link>
    </div>
    <button
      className="mobile-nav-toggle"
      type="button"
      aria-label={isOpen ? 'Close navigation menu' : 'Open navigation menu'}
      aria-expanded={isOpen}
      aria-controls="public-navigation"
      onClick={() => setIsOpen((open) => !open)}
    >
      {isOpen ? <X size={21}/> : <Menu size={21}/>}
    </button>
    <div className="mobile-nav-panel" id="public-navigation" hidden={!isOpen}>
      <nav aria-label="Mobile navigation">
        {navLink('#records', 'records', 'Request types')}
        {navLink('#how-it-works', 'how-it-works', 'How it works')}
        {navLink('#delivery', 'delivery', 'Delivery options')}
        {navLink('#privacy', 'privacy', 'Privacy & security')}
        {navLink('#faqs', 'faqs', 'FAQs')}
      </nav>
      <div className="mobile-nav-actions">
        <Link href="/sign-in" className="nav-signin" data-testid="mobile-link-sign-in" onClick={() => setIsOpen(false)}><LogIn size={16}/> Sign in</Link>
        <Link href="/sign-up" className="nav-create-account" data-testid="mobile-link-create-account" onClick={() => setIsOpen(false)}>Create account <ArrowRight size={15}/></Link>
      </div>
    </div>
  </header>;
}
function RecordServiceCard({service,index}:{service:TranscriptService;index:number}) {
  const turnaround=service.expectedDaysMin!==null&&service.expectedDaysMax!==null
    ?`${service.expectedDaysMin}–${service.expectedDaysMax} working days`
    :'Confirmed in quote';
  return <article className={`record-card${service.active ? '' : ' record-card-inactive'}`}>
    <div className="record-card-top">
      <span className="record-icon"><FileCheck2 size={18}/></span>
      <div className="record-card-top-right">
        {service.active
          ? <span className="record-badge record-badge-open">Accepting</span>
          : <span className="record-badge record-badge-closed">Closed</span>}
        <span className="record-index">{String(index+1).padStart(2,'0')}</span>
      </div>
    </div>
    <h3>{service.name}</h3>
    <p>{service.description}</p>
    {service.priceGhs !== null && service.priceGhs !== undefined && (
      <div className="record-card-price">
        <span className="record-price-label">Service fee</span>
        <b className="record-price-val">{currency(service.priceGhs)}</b>
      </div>
    )}
    <div className={`record-turnaround${service.active ? '' : ' record-unavailable'}`}>
      <Clock3 size={14}/>
      <span>{service.active ? turnaround : 'Unavailable'}</span>
    </div>
  </article>;
}
function RecordCardSkeleton() {
  return <article className="record-card record-card-skeleton" aria-hidden="true">
    <div className="record-card-top"><span className="record-icon rcs-icon"/><span className="rcs-index"/></div>
    <div className="rcs-title"/>
    <div className="rcs-body"/><div className="rcs-body rcs-body-short"/>
    <div className="rcs-footer"/>
  </article>;
}
function Home() {
  const services = useListTranscriptServices();
  const orderedServices = [...(services.data ?? [])].sort(
    (a, b) => publicServiceOrder.indexOf(a.type) - publicServiceOrder.indexOf(b.type),
  );
  return <main className="public-home">
    <PublicNav />
    <section className="hero">
      <div className="hero-copy">
        <h1>Your academic record,<br/><em>handled with care.</em></h1>
        <p className="hero-lede">Request an official transcript, follow each step as it happens, and know exactly what to expect  from submission to delivery.</p>
        <div className="hero-cta">
          <Link href="/sign-up" className="button button-gold" data-testid="link-start-request">Start a request <ArrowRight size={17}/></Link>
          <Link href="/sign-in" className="hero-signin-link" data-testid="link-track-request"><LogIn size={14}/> Sign in to your portal</Link>
        </div>
        <div className="trust-row"><span><ShieldCheck size={16}/> Private by design</span><span><FileCheck2 size={16}/> Issued by university staff</span><span><Clock3 size={16}/> Live status updates</span></div>
      </div>
      <div className="hero-art" aria-label="Illustration of academic documents"><div className="art-orbit orbit-a"/><div className="art-orbit orbit-b"/>
        <div className="document-sheet"><div className="seal"><GraduationCap size={30}/></div><div className="doc-micro">TAKORADI TECHNICAL UNIVERSITY</div><div className="doc-rule"/><div className="doc-head">ACADEMIC<br/>TRANSCRIPT</div><div className="doc-lines"><i/><i/><i/><i/></div><div className="doc-stamp">REQUEST<br/>TRACKED</div></div>
        <div className="float-tag tag-secure"><LockKeyhole size={16}/><span><b>Protected</b><small>Your documents stay private</small></span></div>
        <div className="float-tag tag-tracking"><span className="tag-check"><Check size={16}/></span><span><b>Every step visible</b><small>Track your request live</small></span></div>
        <div className="art-ribbon">ACADEMIC SERVICES · EST. 1954</div>
      </div>
    </section>
    <section className="how-section" id="how-it-works"><div className="how-left"><div className="eyebrow">A CLEAR PATH FORWARD</div><h2>From request<br/>to <em>ready.</em></h2><p>One guided request, a clear quote before payment, and a timestamped record of each university status update.</p><Link href="/sign-up" className="button button-outline-light" data-testid="link-how-start">Make your request <ArrowRight size={16}/></Link></div>
      <div className="steps-stack"><div className="how-step"><b>01</b><div><h3>Choose a record and delivery</h3><p>Select the service you need and review your full GHS quote before checkout.</p></div><CheckCircle2 size={19}/></div><div className="how-step"><b>02</b><div><h3>Submit your details securely</h3><p>Provide your student information and required supporting documents.</p></div><LockKeyhole size={19}/></div><div className="how-step"><b>03</b><div><h3>Follow each university update</h3><p>Track staff review, processing and delivery from your applicant portal.</p></div><ArrowUpRight size={19}/></div></div></section>
    <section className="prepare-section" id="prepare">
      <div className="prepare-heading">
        <div className="eyebrow eyebrow-dark">BEFORE YOU BEGIN</div>
        <h2>A little preparation<br/><em>goes a long way.</em></h2>
        <p>Have these details ready to make your request easier to complete. You can review your selections and quote before submitting.</p>
        <Link href="/sign-up" className="prepare-cta">Create an account to get started <ArrowRight size={15}/></Link>
      </div>
      <div className="prepare-checklist">
        <article className="prepare-card">
          <span className="prepare-icon"><GraduationCap size={20}/></span>
          <div><b>Student details</b><p>Your name, student index number, programme, admission year, and contact phone.</p></div>
          <span className="prepare-number">01</span>
        </article>
        <article className="prepare-card">
          <span className="prepare-icon"><FileLock2 size={19}/></span>
          <div><b>Proof of identity</b><p>Upload a PDF, JPG, or PNG file. The maximum file size is 5 MB.</p></div>
          <span className="prepare-number">02</span>
        </article>
        <article className="prepare-card">
          <span className="prepare-icon"><FileText size={19}/></span>
          <div><b>Reason for your request</b><p>Write a reason of at least 30 characters, or upload a supporting letter.</p></div>
          <span className="prepare-number">03</span>
        </article>
        <article className="prepare-card">
          <span className="prepare-icon"><WalletCards size={19}/></span>
          <div><b>Record and delivery choice</b><p>Select an available record service. Courier delivery also asks for a region and address.</p></div>
          <span className="prepare-number">04</span>
        </article>
      </div>
    </section>
    <section className="records-section" id="records" aria-labelledby="records-heading">
      <div className="records-section-inner">
        <div className="records-header">
          <div className="records-header-copy">
            <div className="eyebrow eyebrow-dark">REQUEST TYPES</div>
            <h2 id="records-heading">What can you <em>request?</em></h2>
            <p>Explore the university's available academic record services. Each service shows transparent turnaround and fees before checkout.</p>
          </div>
          <div className="records-header-action">
            <Link href="/sign-up" className="records-cta" data-testid="link-records-start">Start a request <ArrowRight size={16}/></Link>
          </div>
        </div>
        <div className="records-grid" aria-live="polite">
          {services.isLoading
            ? <><RecordCardSkeleton/><RecordCardSkeleton/><RecordCardSkeleton/><RecordCardSkeleton/></>
            : services.isError
            ? <div className="records-state records-error" role="alert">
                <span className="records-error-icon"><AlertTriangle size={20}/></span>
                <div className="records-error-body">
                  <b>Request types couldn't be loaded</b>
                  <p>There was a problem fetching the available services. Check your connection and try again.</p>
                </div>
                <button type="button" onClick={()=>void services.refetch()} className="records-retry"><RefreshCw size={13}/> Try again</button>
              </div>
            : orderedServices.length
            ? orderedServices.map((service,index)=><RecordServiceCard key={service.type} service={service} index={index}/>)
            : <div className="records-state records-empty" role="status">
                <span className="records-empty-icon"><FileText size={22}/></span>
                <b>Services are being configured</b>
                <p>The university is setting up available request types and fees. Check back soon or contact the registrar's office for assistance.</p>
              </div>}
        </div>
        <div className="records-trust-bar">
          <div className="records-trust-item"><ShieldCheck size={15}/><span>Official university certification</span></div>
          <div className="records-trust-item"><FileCheck2 size={15}/><span>Registrar's seal &amp; signatures</span></div>
          <div className="records-trust-item"><Clock3 size={15}/><span>Step-by-step live tracking</span></div>
        </div>
      </div>
    </section>
    <section className="delivery-section" id="delivery">
      <div className="delivery-heading">
        <div className="eyebrow eyebrow-dark">DELIVERY THAT FITS YOUR REQUEST</div>
        <h2>Choose how your<br/><em>record reaches you.</em></h2>
        <p>Select an available delivery method during your request. The exact fee and estimated turnaround are shown in your quote — before you pay.</p>
        <div className="delivery-quote-note"><ShieldCheck size={14}/><span>Your full cost breakdown appears before checkout. No surprises.</span></div>
      </div>
      <div className="delivery-options">
        <article className="delivery-card delivery-digital">
          <div className="delivery-card-top"><span className="delivery-icon"><Download size={20}/></span><span className="delivery-label">DIGITAL</span></div>
          <h3>Secure digital delivery</h3>
          <p>When university staff complete your request and make the transcript available, sign in to securely download it from your request page.</p>
          <div className="delivery-feature-list">
            <div className="delivery-feature"><Check size={13}/><span>Instant access via your account</span></div>
            <div className="delivery-feature"><Check size={13}/><span>No shipping wait time</span></div>
            <div className="delivery-feature"><Check size={13}/><span>Downloaded through secure portal</span></div>
          </div>
          <div className="delivery-note"><LockKeyhole size={15}/><span>Your completed transcript is accessed through your account only.</span></div>
        </article>
        <article className="delivery-card delivery-courier">
          <div className="delivery-card-top"><span className="delivery-icon"><Truck size={20}/></span><span className="delivery-label">COURIER</span></div>
          <h3>Courier to your address</h3>
          <p>Choose from the delivery regions currently enabled by the university and provide the recipient and address details.</p>
          <div className="delivery-feature-list">
            <div className="delivery-feature"><Check size={13}/><span>Region-based pricing shown in quote</span></div>
            <div className="delivery-feature"><Check size={13}/><span>Recipient name and address collected</span></div>
            <div className="delivery-feature"><Check size={13}/><span>Tracking updates posted to your portal</span></div>
          </div>
          <div className="delivery-note"><MapPin size={15}/><span>Available regions, fees, and turnaround appear in your quote.</span></div>
        </article>
      </div>
    </section>
    <section className="faq-section" id="faqs">
      <div className="faq-intro">
        <div className="faq-kicker"><CircleHelp size={15}/> GOOD TO KNOW</div>
        <h2>Questions, answered.</h2>
        <p>Everything you need to know before you start your request.</p>
        <div className="faq-help-card">
          <span>READY WHEN YOU ARE</span>
          <b>Create your account to begin a request.</b>
          <Link href="/sign-up" className="faq-help-link">Create an account <ArrowRight size={14}/></Link>
        </div>
      </div>
      <div className="faq-list">
        <details><summary><span className="faq-number">01</span><span className="faq-question">Who prepares and issues my transcript?</span><span className="faq-toggle"><ChevronDown size={17}/></span></summary><p>ScholarVault helps you submit and track your request. Your academic record is prepared and issued exclusively by authorised Takoradi Technical University staff. ScholarVault does not alter or create any academic records.</p></details>
        <details><summary><span className="faq-number">02</span><span className="faq-question">When will I see the total cost?</span><span className="faq-toggle"><ChevronDown size={17}/></span></summary><p>Your full service and delivery quote in Ghana cedis (GHS) is shown during the request wizard — before you proceed to payment. There are no hidden fees. The quote includes the service fee and any applicable delivery charge.</p></details>
        <details><summary><span className="faq-number">03</span><span className="faq-question">How can I follow my request?</span><span className="faq-toggle"><ChevronDown size={17}/></span></summary><p>Sign in to your account to view your request's live status. Every time university staff update your request — from verification through to delivery — a timestamped entry appears on your personal timeline.</p></details>
        <details><summary><span className="faq-number">04</span><span className="faq-question">How long does processing take?</span><span className="faq-toggle"><ChevronDown size={17}/></span></summary><p>Expected turnaround is shown with each service when configured by the university. Processing time depends on identity verification and begins after payment is confirmed. For courier delivery, additional transit time is included in your quote.</p></details>
        <details><summary><span className="faq-number">05</span><span className="faq-question">What documents do I need to upload?</span><span className="faq-toggle"><ChevronDown size={17}/></span></summary><p>You will need a valid proof of identity — a PDF, JPG, or PNG up to 5 MB. If you cannot provide a written reason of at least 30 characters, you may upload a supporting letter instead (also up to 5 MB). Completed transcript PDFs for digital delivery are limited to 20 MB.</p></details>
        <details><summary><span className="faq-number">06</span><span className="faq-question">What happens if there is an issue with my request?</span><span className="faq-toggle"><ChevronDown size={17}/></span></summary><p>If university staff flag an issue — such as mismatched details or a missing document — your request is paused and an issue note appears on your timeline. Contact the university service desk with your tracking code to resolve it. Once resolved, staff can return the request to its previous stage.</p></details>
        <details><summary><span className="faq-number">07</span><span className="faq-question">Can I get a refund if my request is cancelled?</span><span className="faq-toggle"><ChevronDown size={17}/></span></summary><p>Refunds are processed by the university administrator on a case-by-case basis. If your request is cancelled after payment, contact the registrar's office with your tracking code. Refund status will be reflected on your portal timeline once processed.</p></details>
        <details><summary><span className="faq-number">08</span><span className="faq-question">Is my personal information safe?</span><span className="faq-toggle"><ChevronDown size={17}/></span></summary><p>Yes. Your identity documents and supporting files are uploaded directly to secure private storage. Only authorised university staff processing your request can access them. Files are never displayed publicly and access is strictly limited to those handling your case.</p></details>
      </div>
    </section>
    <section className="assurance-section" id="privacy" aria-labelledby="privacy-heading">
      <div className="privacy-main">
        <div className="privacy-icon"><FileLock2 size={22}/></div>
        <div className="privacy-copy">
          <div className="privacy-kicker"><span/> YOUR INFORMATION IS PROTECTED</div>
          <h2 id="privacy-heading">Private documents.<br/><span>University-side access only.</span></h2>
          <p>Identity and supporting files are uploaded directly to secure storage. Access is limited to authorized university staff handling your request.</p>
        </div>
      </div>
      <div className="privacy-points">
        <div><span><LockKeyhole size={17}/></span><b>Securely stored</b><small>Your uploaded files go to secure storage.</small></div>
        <div><span><ShieldCheck size={17}/></span><b>Limited access</b><small>Authorized staff handle your request.</small></div>
        <div><span><FileCheck2 size={17}/></span><b>Private portal</b><small>Your submitted files aren't shown in the portal.</small></div>
      </div>
      <div className="privacy-seal"><ShieldCheck size={24}/><span>PRIVATE<br/>BY DESIGN</span></div>
    </section>
    <footer className="public-footer" aria-labelledby="footer-heading">
      <div className="footer-highlights" aria-hidden="true">
        <div className="footer-highlights-track">
          <span>Secure transcript requests</span><i>✦</i><span>Transparent progress tracking</span><i>✦</i><span>Private by design</span><i>✦</i>
          <span>Secure transcript requests</span><i>✦</i><span>Transparent progress tracking</span><i>✦</i><span>Private by design</span><i>✦</i>
        </div>
      </div>
      <div className="footer-main">
        <div className="footer-copy">
          <p className="footer-eyebrow">YOUR ACADEMIC JOURNEY, MADE CLEAR</p>
          <h2 id="footer-heading">Ready to begin?</h2>
          <p className="footer-intro">Request an official transcript, see the details before you submit, and follow your request from start to finish.</p>
        </div>
        <div className="footer-actions">
          <Link href="/sign-up" className="footer-cta footer-cta-primary" data-testid="footer-start-request">Start a request <ArrowRight size={17}/></Link>
          <Link href="/sign-in" className="footer-cta footer-cta-secondary" data-testid="footer-sign-in"><LogIn size={17}/> Sign in to your portal</Link>
        </div>
      </div>
      <div className="footer-details">
        <div className="footer-about">
          <Brand light footer/>
          <p>A secure, straightforward way to request and track your academic transcripts online.</p>
        </div>
        <nav className="footer-column" aria-label="Explore ScholarVault">
          <h3>Explore</h3>
          <a href="#records">Request types</a>
          <a href="#how-it-works">How it works</a>
          <a href="#prepare">Before you begin</a>
          <a href="#delivery">Delivery options</a>
          <a href="#faqs">FAQs</a>
          <a href="#privacy">Privacy &amp; security</a>
        </nav>
        <nav className="footer-column" aria-label="Your account">
          <h3>Your account</h3>
          <Link href="/sign-up">Create an account</Link>
          <Link href="/sign-in">Sign in</Link>
          <Link href="/sign-in">Track a request</Link>
        </nav>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} ScholarVault</span>
        <button className="footer-back-top" type="button" aria-label="Back to top" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><ArrowRight size={17}/></button>
      </div>
    </footer>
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
  const destination = summary.data?.role === 'admin' ? '/admin' : '/app';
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
  const [location] = useLocation();
  const isApplicantHome = location === '/app';
  const isNewRequest = location === '/app/requests/new';
  const isAdminOverview = location === '/admin';
  const isStaffQueue = location === '/staff/queue';
  const isAdminPricing = location === '/admin/pricing';
  return <div className="portal-layout">
      <aside className={`side-nav ${open?'side-open':''}`} aria-label="Portal navigation">
        <div className="side-brand">
          <Brand light/>
          <button className="mobile-close" aria-label="Close navigation" onClick={()=>setOpen(false)}><X/></button>
        </div>
        <div className="side-caption">{summary.data?.role==='admin'?'ADMINISTRATION':'STUDENT SERVICES'}</div>
        {summary.data?.role==='applicant'&&<>
          <Link href="/app" className={`side-link${isApplicantHome?' side-link-active':''}`} aria-current={isApplicantHome?'page':undefined} data-testid="nav-overview" onClick={()=>setOpen(false)}><span className="side-glyph"><BookOpen size={17}/></span><span className="side-link-label">Overview</span></Link>
          <Link href="/app/requests/new" className={`side-link${isNewRequest?' side-link-active':''}`} aria-current={isNewRequest?'page':undefined} data-testid="nav-new-request" onClick={()=>setOpen(false)}><span className="side-glyph"><FileText size={17}/></span><span className="side-link-label">New request</span></Link>
        </>}
        {summary.data?.role==='admin'&&<>
          <Link href="/admin" className={`side-link${isAdminOverview?' side-link-active':''}`} aria-current={isAdminOverview?'page':undefined} data-testid="nav-admin-overview" onClick={()=>setOpen(false)}><span className="side-glyph"><Activity size={17}/></span><span className="side-link-label">Overview</span></Link>
          <Link href="/staff/queue" className={`side-link${isStaffQueue?' side-link-active':''}`} aria-current={isStaffQueue?'page':undefined} data-testid="nav-staff-queue" onClick={()=>setOpen(false)}><span className="side-glyph"><FileCheck2 size={17}/></span><span className="side-link-label">Work queue</span></Link>
          <Link href="/admin/pricing" className={`side-link${isAdminPricing?' side-link-active':''}`} aria-current={isAdminPricing?'page':undefined} data-testid="nav-admin-pricing" onClick={()=>setOpen(false)}><span className="side-glyph"><WalletCards size={17}/></span><span className="side-link-label">Pricing &amp; settings</span></Link>
        </>}
        <div className="side-foot">
          <div className="side-security"><span className="side-security-icon"><ShieldCheck size={16}/></span><span><b>Secure portal</b><small>Your records are protected</small></span></div>
          <SignOutControl/>
        </div>
      </aside>
    {open&&<button className="side-backdrop" onClick={()=>setOpen(false)} aria-label="Close navigation"/>}
    <section className="portal-main"><header className="portal-top"><button className="mobile-menu" onClick={()=>setOpen(true)} aria-label="Open navigation"><Menu/></button><div className="breadcrumb">Academic services <span>/</span> <b>Transcript portal</b></div><div className="portal-user"><PortalIdentity/><SignOutControl compact/></div></header>{children}</section>
  </div>;
}
function PortalIdentity() {
  const { isLoaded, user } = useUser();
  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();
  const email = user?.primaryEmailAddress?.emailAddress;
  const displayName = fullName || email || user?.username || 'My portal';
  const initialsSource = fullName || email?.split('@')[0] || user?.username || 'TTU';
  const initials = initialsSource
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
  return <><span className="user-avatar" aria-hidden="true">{initials || 'TT'}</span><span title={email ?? undefined}>{isLoaded ? displayName : 'Loading account…'}</span></>;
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
  return <Link href={`/app/requests/${request.id}`} className="request-row" data-testid={`request-row-${request.id}`}><div className="request-icon"><FileText size={18}/></div><div className="request-description"><b>{recordTypeLabel(request.transcriptType)}</b><span>{request.trackingCode} · {request.copyCount} {request.copyCount===1?'copy':'copies'}</span></div><div className="request-date">{date(request.createdAt)}</div><Status value={request.status}/><ArrowRight size={17} className="row-arrow"/></Link>;
}
function ApplicantHome() {
  const summary=useGetDashboardSummary(); const requests=useListMyRequests(); const services=useListTranscriptServices();
  const { user } = useUser();
  if(summary.isLoading||requests.isLoading||services.isLoading)return <PortalFrame><LoadingPage/></PortalFrame>;
  if(summary.isError)return <PortalFrame><ErrorPage retry={()=>summary.refetch()}/></PortalFrame>;
  if(requests.isError)return <PortalFrame><ErrorPage retry={()=>requests.refetch()}/></PortalFrame>;
  if(services.isError)return <PortalFrame><ErrorPage retry={()=>services.refetch()}/></PortalFrame>;
  const s=summary.data!;
  const accepting=(services.data??[]).some(service=>service.active);
  const firstName=user?.firstName?.trim();
  return <PortalFrame><main className="page-content dashboard-content">
    <section className="dashboard-welcome" aria-labelledby="dashboard-title">
      <div className="dashboard-welcome-copy">
        <div className="eyebrow">YOUR TRANSCRIPT DESK</div>
        <h1 id="dashboard-title">{firstName ? `Welcome back, ${firstName}.` : 'Welcome back.'}</h1>
        <p>Keep your academic record requests moving, all from one secure place.</p>
      </div>
      <div className="dashboard-welcome-side">
        <div className="dashboard-emblem"><BookOpen size={23}/></div>
        <div><span>YOUR ACADEMIC RECORDS</span><b>Clear, secure, trackable.</b></div>
        {accepting&&<Link href="/app/requests/new" className="button button-primary dashboard-new-request" data-testid="button-new-request"><span className="plus-mark">+</span> New request <ArrowRight size={15}/></Link>}
      </div>
    </section>
    {!accepting&&<div className="setup-notice" role="status"><Clock3 size={17}/><span>New request intake is not open yet. Approved services and fees will appear here when configured.</span></div>}
    <section className="dashboard-metrics" aria-label="Request summary">
      <div className="metric-row">
        <div className="metric-card metric-feature"><span className="metric-label">In progress</span><strong>{s.activeRequests}</strong><span className="metric-foot"><span className="metric-dot"/>University is working on these</span></div>
        <div className="metric-card"><span className="metric-label">All requests</span><strong>{s.totalRequests}</strong><span className="metric-foot">Since you joined</span></div>
        <div className="metric-card"><span className="metric-label">Completed</span><strong>{s.completedRequests}</strong><span className="metric-foot">Ready or delivered</span></div>
        <div className="metric-card metric-awaiting"><span className="metric-label">Awaiting payment</span><strong>{s.awaitingPayment}</strong><span className="metric-foot">Continue checkout when ready</span></div>
      </div>
    </section>
    <section className="panel requests-panel dashboard-requests">
      <div className="panel-heading"><div><div className="eyebrow eyebrow-dark">REQUEST HISTORY</div><h2>Your requests</h2><p className="dashboard-panel-subtitle">Review the latest updates and open a request to see its details.</p></div><span className="count-chip">{requests.data?.length ?? 0} {requests.data?.length === 1 ? 'request' : 'requests'}</span></div>
      {requests.data?.length ? <div className="request-list">{requests.data.map(r=><RequestRow key={r.id} request={r}/>)}</div>:<div className="empty-compact"><span className="empty-icon"><FileText/></span><h3>{accepting?'No requests yet':'Request intake is being configured'}</h3><p>{accepting?'Your transcript requests will appear here as soon as you submit one.':'The university will publish approved services and fees before opening submissions.'}</p>{accepting&&<Link href="/app/requests/new" className="button button-primary" data-testid="link-first-request">Start your first request <ArrowRight size={15}/></Link>}</div>}
    </section><div className="privacy-note"><ShieldCheck size={16}/><span><b>Secure by design.</b> Documents are only visible to authorized staff processing your request.</span></div>
  </main></PortalFrame>;
}
type Draft = {
  transcriptType: TranscriptTypeValue; copyCount:number; deliveryMethod:'digital'|'courier'; deliveryRegion:string;
  studentName:string; studentIndex:string; studentCategory:string; educationStatus:string; programme:string; department:string;
  applicantStatus:string; admissionYear:number; completionYear:string; phone:string; reason:string;
  identityObjectPath:string; supportingObjectPath:string; foreignInstitution:string; foreignCountry:string;
  recipientName:string; recipientPhone:string; deliveryCity:string; deliveryAddress:string;
};
const initialDraft:Draft={transcriptType:TranscriptType.academic,copyCount:1,deliveryMethod:DeliveryMethod.digital,deliveryRegion:'',studentName:'',studentIndex:'',studentCategory:StudentCategory.hnd,educationStatus:EducationStatus.regular,programme:'',department:'',applicantStatus:ApplicantStatus.graduate,admissionYear:2020,completionYear:'',phone:'',reason:'',identityObjectPath:'',supportingObjectPath:'',foreignInstitution:'',foreignCountry:'',recipientName:'',recipientPhone:'',deliveryCity:'',deliveryAddress:''};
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
      if(!allowed.includes(file.type)||file.size>5*1024*1024)throw new Error('Choose a PDF, JPG or PNG up to 5 MB.');
      const result=await upload.mutateAsync({data:{name:file.name,size:file.size,contentType:file.type as 'application/pdf'|'image/jpeg'|'image/png',documentType:kind==='identity'?UploadUrlInputDocumentType.identity:UploadUrlInputDocumentType.supporting_letter}});
      const response=await fetch(result.uploadURL,{method:'PUT',headers:{'Content-Type':file.type},body:file});
      if(!response.ok)throw new Error('The file could not be uploaded. Please try again.');
      set(kind==='identity'?'identityObjectPath':'supportingObjectPath',result.objectPath);
    } catch(e){setError(e instanceof Error?e.message:'Upload failed. Please try again.');}
    finally{setUploading('');}
  }
  function next() {
    setError('');
    if(step===0){
      const name=draft.studentName.trim(),index=draft.studentIndex.trim(),programme=draft.programme.trim(),phone=draft.phone.trim();
      const admission=Number(draft.admissionYear),completion=draft.completionYear?Number(draft.completionYear):null;
      const detailsOk=name.length>=2&&index.length>=2&&programme.length>=2&&phone.length>=7&&phone.length<=40&&Number.isInteger(admission)&&admission>=1950&&admission<=2100;
      const completionOk=!completion||(Number.isInteger(completion)&&completion>=1950&&completion<=2100&&!(draft.applicantStatus===ApplicantStatus.graduate&&completion<admission));
      const reasonOk=(draft.reason.trim().length>=30)||!!draft.supportingObjectPath;
      if(!detailsOk||!completionOk||!reasonOk||!draft.identityObjectPath){setError('Check your student details: names need at least 2 characters, phone must be 7–40 characters, years must be between 1950 and 2100, provide a reason of at least 30 characters or upload a supporting letter, and upload proof of identity.');return;}
    }
    if(step===1&&!services.data?.some(service=>service.type===draft.transcriptType&&service.active)){setError('This record service is not accepting requests yet. Please return when the university has configured its approved price and turnaround.');return;}
    if(step===1&&draft.transcriptType==='foreign_transcript'&&(!draft.foreignInstitution.trim()||!draft.foreignCountry.trim())){setError('Enter the receiving institution and destination country for a foreign transcript.');return;}
    if(step===1&&draft.deliveryMethod==='courier'&&(!draft.deliveryRegion||!draft.recipientName.trim()||!draft.recipientPhone.trim()||!draft.deliveryCity.trim()||!draft.deliveryAddress.trim())){setError('Complete the courier region, recipient name, recipient phone, delivery city, and full delivery address.');return;}
    setStep(s=>Math.min(2,s+1));
  }
  async function submit(e:FormEvent) {
    e.preventDefault();setError('');
    const data={...draft,copyCount:Number(draft.copyCount),studentCategory:draft.studentCategory as typeof StudentCategory[keyof typeof StudentCategory],educationStatus:draft.educationStatus as typeof EducationStatus[keyof typeof EducationStatus],applicantStatus:draft.applicantStatus as typeof ApplicantStatus[keyof typeof ApplicantStatus],admissionYear:Number(draft.admissionYear),completionYear:draft.completionYear?Number(draft.completionYear):null,department:draft.department||null,reason:draft.reason.trim()||null,deliveryRegion:draft.deliveryMethod==='courier'?draft.deliveryRegion:null,supportingObjectPath:draft.supportingObjectPath||null,foreignInstitution:draft.transcriptType==='foreign_transcript'?draft.foreignInstitution||null:null,foreignCountry:draft.transcriptType==='foreign_transcript'?draft.foreignCountry||null:null,recipientName:draft.deliveryMethod==='courier'?draft.recipientName||null:null,recipientPhone:draft.deliveryMethod==='courier'?draft.recipientPhone||null:null,deliveryCity:draft.deliveryMethod==='courier'?draft.deliveryCity||null:null,deliveryAddress:draft.deliveryMethod==='courier'?draft.deliveryAddress||null:null};
    try{const created=await create.mutateAsync({data});await qc.invalidateQueries({queryKey:getListMyRequestsQueryKey()});await qc.invalidateQueries({queryKey:getGetDashboardSummaryQueryKey()});go(`/app/requests/${created.id}`);}catch(e){setError(e instanceof Error?e.message:'Your request could not be submitted. Please review and try again.');}
  }
  return <PortalFrame><main className="page-content wizard-content"><section className="wizard-intro">
    <Link href="/app" className="back-link" data-testid="link-wizard-back"><ArrowLeft size={15}/> Back to overview</Link>
    <PageHeading eyebrow="NEW TRANSCRIPT REQUEST" heading="Let's get this right." sub="A few details help us verify and deliver your academic record."/>
    <div className="wizard-progress" aria-label={`Step ${step+1} of 3`}>
      <div className="wizard-progress-bar"><i style={{width:`${((step+1)/3)*100}%`}}/></div>
      <div className="wizard-step-labels">{['Student details','Record & delivery','Review & submit'].map((x,i)=><span key={x} className={i===step?'current':i<step?'done':''} aria-current={i===step?'step':undefined}><b>{i<step?<Check size={13}/>:String(i+1).padStart(2,'0')}</b>{x}</span>)}</div>
    </div>
  </section>
    <form onSubmit={submit} className="wizard-grid"><div className="wizard-main">
      {step===0&&<section className="panel form-panel"><div className="form-section-head"><span className="form-step">01</span><div><h2>Student information</h2><p>Enter your details as they appear in university records.</p></div></div><div className="field-grid">
        <Field label="Full name" required><input data-testid="input-student-name" value={draft.studentName} onChange={e=>set('studentName',e.target.value)} placeholder="Name used during your studies"/></Field>
        <Field label="Student index number" required><input data-testid="input-student-index" value={draft.studentIndex} onChange={e=>set('studentIndex',e.target.value)} placeholder="e.g. HND/IT/20/0042"/></Field>
        <Field label="Programme of study" required><input data-testid="input-programme" value={draft.programme} onChange={e=>set('programme',e.target.value)} placeholder="Your programme"/></Field>
        <Field label="Department"><input data-testid="input-department" value={draft.department} onChange={e=>set('department',e.target.value)} placeholder="Department name"/></Field>
        <Field label="Certification type"><select data-testid="select-student-category" value={draft.studentCategory} onChange={e=>set('studentCategory',e.target.value)}>{[StudentCategory.hnd,StudentCategory.degree,StudentCategory.top_up].map(v=><option key={v} value={v}>{certificationTypeLabel(v)}</option>)}</select></Field>
        <Field label="Education status" required><select data-testid="select-education-status" value={draft.educationStatus} onChange={e=>set('educationStatus',e.target.value)}>{Object.values(EducationStatus).map(v=><option key={v} value={v}>{educationStatusLabel(v)}</option>)}</select></Field>
        <Field label="Current status"><select data-testid="select-applicant-status" value={draft.applicantStatus} onChange={e=>set('applicantStatus',e.target.value)}><option value={ApplicantStatus.graduate}>Graduate</option><option value={ApplicantStatus.continuing}>Continuing student</option></select></Field>
        <Field label="Admission year" required><input type="number" min="1950" max="2100" data-testid="input-admission-year" value={draft.admissionYear} onChange={e=>set('admissionYear',e.target.value)}/></Field>
        <Field label="Completion year"><input type="number" min="1950" max="2100" data-testid="input-completion-year" value={draft.completionYear} onChange={e=>set('completionYear',e.target.value)} placeholder="If completed"/></Field>
        <Field label="Phone number" required><input data-testid="input-phone" value={draft.phone} onChange={e=>set('phone',e.target.value)} placeholder="+233 …"/></Field>
        <Field label="Reason for request" wide><textarea data-testid="input-reason" value={draft.reason} onChange={e=>set('reason',e.target.value)} placeholder="At least 30 characters, unless you upload a supporting letter" rows={3}/><small className="field-hint">Enter at least 30 characters, or upload a supporting letter instead.</small></Field>
        <Field label="Proof of identity" required wide><UploadField label="Upload an ID document" path={draft.identityObjectPath} busy={uploading==='identity'} onFile={f=>uploadFile(f,'identity')} testId="input-identity-file"/></Field>
        <Field label="Supporting letter (optional)" wide><UploadField label="Upload supporting document" path={draft.supportingObjectPath} busy={uploading==='supporting_letter'} onFile={f=>uploadFile(f,'supporting_letter')} testId="input-supporting-file"/></Field>
      </div></section>}
      {step===1&&<section className="panel form-panel"><div className="form-section-head"><span className="form-step">02</span><div><h2>Record & delivery</h2><p>Choose the official record and how it should reach you.</p></div></div><div className="field-grid">
        {services.isLoading&&<p className="field-hint" role="status">Checking which services are accepting requests…</p>}
        {services.isError&&<InlineError retry={()=>services.refetch()}/>}
        {!services.isLoading&&!services.isError&&!(services.data??[]).some(service=>service.active)&&<p className="field-hint" role="status">No record services are accepting requests yet. The university must configure approved prices and turnaround times first.</p>}
        <Field label="Record type" required wide><div className="choice-row">{Object.values(TranscriptType).map(v=>{const available=(services.data??[]).some(service=>service.type===v&&service.active);const description={academic:'Official academic record',english_proficiency:'English-language instruction letter',foreign_transcript:'For institutions outside Ghana',attestation:'Verify a document, signature, or statement'}[v];return <button type="button" key={v} disabled={!available} onClick={()=>set('transcriptType',v)} className={`choice-card ${draft.transcriptType===v&&available?'selected':''}`} data-testid={`choice-transcript-${v}`}><FileText size={18}/><b>{recordTypeLabel(v)}</b><small>{description}{available?'':' · Not available yet'}</small></button>})}</div></Field>
        {draft.transcriptType==='foreign_transcript'&&<><Field label="Receiving institution" required><input data-testid="input-foreign-institution" value={draft.foreignInstitution} onChange={e=>set('foreignInstitution',e.target.value)} placeholder="Institution name"/></Field><Field label="Country" required><input data-testid="input-foreign-country" value={draft.foreignCountry} onChange={e=>set('foreignCountry',e.target.value)} placeholder="Destination country"/></Field></>}
        <Field label="Number of copies" required><select data-testid="select-copy-count" value={draft.copyCount} onChange={e=>set('copyCount',Number(e.target.value))}>{Array.from({length:10},(_,i)=><option value={i+1} key={i+1}>{i+1} {i===0?'copy':'copies'}</option>)}</select></Field>
        <Field label="Delivery method" required><select data-testid="select-delivery-method" value={draft.deliveryMethod} onChange={e=>set('deliveryMethod',e.target.value)}><option value="digital">Digital delivery</option><option value="courier">Courier delivery</option></select></Field>
        {draft.deliveryMethod==='courier'&&<><Field label="Delivery region" required><select data-testid="select-delivery-region" value={draft.deliveryRegion} onChange={e=>set('deliveryRegion',e.target.value)} disabled={rates.isLoading||rates.isError}><option value="">{rates.isLoading?'Loading active regions…':'Choose an active delivery region'}</option>{(rates.data??[]).map(rate=><option value={rate.regionKey} key={rate.regionKey}>{rate.regionName} · {currency(rate.feeGhs)} · {rate.expectedDaysMin===null||rate.expectedDaysMax===null?'Turnaround not configured':`${rate.expectedDaysMin}–${rate.expectedDaysMax} days`}</option>)}</select>{rates.isError?<button type="button" className="field-hint retry-inline" onClick={()=>rates.refetch()}>Delivery regions could not load. Try again.</button>:!rates.isLoading&&!rates.data?.length?<small className="field-hint">No active courier regions are currently available.</small>:<small className="field-hint">Only regions currently enabled by the university are shown.</small>}</Field><Field label="Recipient name" required><input data-testid="input-recipient-name" value={draft.recipientName} onChange={e=>set('recipientName',e.target.value)} placeholder="Person receiving the parcel"/></Field><Field label="Recipient phone" required><input data-testid="input-recipient-phone" value={draft.recipientPhone} onChange={e=>set('recipientPhone',e.target.value)} placeholder="+233 …"/></Field><Field label="Delivery city" required><input data-testid="input-delivery-city" value={draft.deliveryCity} onChange={e=>set('deliveryCity',e.target.value)} placeholder="City or town"/></Field><Field label="Full street address" required wide><textarea data-testid="input-delivery-address" value={draft.deliveryAddress} onChange={e=>set('deliveryAddress',e.target.value)} rows={2} placeholder="House number, street, digital address"/></Field></>}
      </div></section>}
      {step===2&&<section className="panel form-panel review-panel"><div className="form-section-head"><span className="form-step">03</span><div><h2>Review your request</h2><p>Check the details before creating your request.</p></div></div><div className="review-block"><span>Student</span><b>{draft.studentName||'—'}</b><small>{draft.studentIndex} · {draft.programme}</small><small>{certificationTypeLabel(draft.studentCategory)} · {educationStatusLabel(draft.educationStatus)}</small></div><div className="review-block"><span>Record</span><b>{recordTypeLabel(draft.transcriptType)} · {draft.copyCount} {draft.copyCount===1?'copy':'copies'}</b><small>{title(draft.deliveryMethod)} delivery {draft.deliveryRegion?`· ${draft.deliveryRegion}`:''}</small></div><div className="review-block"><span>Contact & reason</span><b>{draft.phone}</b><small>{draft.reason.trim()||(draft.supportingObjectPath?'Reason provided in supporting letter':'No reason provided')}</small>{draft.supportingObjectPath&&<small>Supporting letter uploaded</small>}</div><div className="review-private"><LockKeyhole size={17}/> Your uploaded identity document is private and only shared with authorized university staff.</div></section>}
      {error&&<div className="form-error" role="alert"><CircleHelp size={17}/>{error}</div>}
      <div className="wizard-actions">{step>0&&<button type="button" className="button button-soft" onClick={()=>setStep(s=>s-1)} data-testid="button-wizard-previous"><ArrowLeft size={15}/> Previous</button>}{step<2?<button type="button" className="button button-primary" onClick={next} data-testid="button-wizard-next">Continue <ArrowRight size={16}/></button>:<button type="submit" className="button button-primary" disabled={create.isPending||!quote.data} data-testid="button-submit-request">{create.isPending?'Submitting…':'Create request'} <Check size={16}/></button>}</div>
    </div><aside className="wizard-aside"><div className="quote-card"><div className="quote-head"><span><WalletCards size={17}/></span><div><b>Your estimate</b><small>University-calculated quote</small></div></div>{quote.isLoading?<div className="skeleton quote-skeleton"/>:quote.isError?<InlineError retry={()=>quote.refetch()}/>:quote.data?<><div className="quote-line"><span>Transcript service</span><b>{currency(quote.data.serviceFeeGhs)}</b></div><div className="quote-line"><span>Delivery</span><b>{currency(quote.data.deliveryFeeGhs)}</b></div><div className="quote-total"><span>Total due</span><b>{currency(quote.data.totalGhs)}</b></div><div className="quote-line"><span>Estimated turnaround</span><b>{quote.data.expectedDaysMin}–{quote.data.expectedDaysMax} working days</b></div><div className="quote-currency">GHS · Ghana cedis</div></>:<div className="quote-placeholder">Select transcript and delivery details to see your quote.</div>}</div><div className="aside-note"><ShieldCheck size={18}/><div><b>Secure submission</b><p>Your uploaded files are stored privately. The tracking code is visible only in your signed-in portal.</p></div></div><div className="aside-note"><Clock3 size={18}/><div><b>University processing</b><p>Estimated working days begin after payment and verification.</p></div></div></aside></form>
  </main></PortalFrame>;
}
function Field({label,required,wide,children}:{label:string;required?:boolean;wide?:boolean;children:ReactNode}) { return <label className={`field ${wide?'field-wide':''}`}><span>{label}{required&&<i> *</i>}</span>{children}</label>; }
function UploadField({label,path,busy,onFile,testId,accept='.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg'}:{label:string;path:string;busy:boolean;onFile:(f:File)=>void;testId:string;accept?:string}) {
  return <label className={`upload-field ${path?'uploaded':''}`}><input type="file" accept={accept} data-testid={testId} onChange={e=>e.target.files?.[0]&&onFile(e.target.files[0])}/><span className="upload-icon">{path?<CheckCircle2/>:<UploadCloud/>}</span><span className="upload-text"><b>{path?'Document uploaded':busy?'Uploading securely…':label}</b><small>{path?'Your private file is ready':'PDF, JPG or PNG · up to 5 MB'}</small></span>{!busy&&!path&&<span className="upload-cta">Browse</span>}{busy&&<span className="tiny-loader"/>}</label>;
}
function triggerBlobDownload(blob:Blob,filename:string) {
  const url=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=url;anchor.download=filename;anchor.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function TrackingPage({id}:{id:string}) {
  const request=useGetTranscriptRequest(id,{query:{queryKey:getGetTranscriptRequestQueryKey(id),enabled:!!id,refetchInterval:30_000}});
  const timeline=useGetRequestTimeline(id,{query:{queryKey:getGetRequestTimelineQueryKey(id),enabled:!!id,refetchInterval:30_000}});
  const checkout=useStartRequestCheckout();const cancel=useCancelTranscriptRequest();const qc=useQueryClient();const [checkoutError,setCheckoutError]=useState('');
  const paymentReference=new URLSearchParams(window.location.search).get('reference')?.trim()??'';
  const paymentVerification=useVerifyPayment({reference:paymentReference},{query:{queryKey:getVerifyPaymentQueryKey({reference:paymentReference}),enabled:!!paymentReference,retry:false}});
  useEffect(()=>{if(paymentVerification.data?.paymentStatus==='succeeded'&&!paymentVerification.data.needsAttention){void qc.invalidateQueries({queryKey:getGetTranscriptRequestQueryKey(id)});void qc.invalidateQueries({queryKey:getGetRequestTimelineQueryKey(id)});void qc.invalidateQueries({queryKey:getListMyRequestsQueryKey()});void qc.invalidateQueries({queryKey:getGetDashboardSummaryQueryKey()});}},[id,paymentVerification.data?.paymentStatus,paymentVerification.data?.needsAttention,qc]);
  const transcriptPath=request.data?.transcriptObjectPath?.replace(/^\/objects\//,'')??'';
  const transcriptFile=useGetPrivateDocument(transcriptPath,{query:{queryKey:getGetPrivateDocumentQueryKey(transcriptPath),enabled:!!transcriptPath&&request.data?.status===RequestStatus.completed&&request.data?.deliveryMethod===DeliveryMethod.digital}});
  if(request.isLoading)return <PortalFrame><LoadingPage/></PortalFrame>;
  if(request.isError||!request.data)return <PortalFrame><ErrorPage retry={()=>request.refetch()}/></PortalFrame>;
  const r=request.data;
  const guidance=requestStatusGuidance(r.status,r.deliveryMethod,r.expectedDaysMax);
  async function downloadTranscript(){setCheckoutError('');const result=await transcriptFile.refetch();if(result.data instanceof Blob)triggerBlobDownload(result.data,`${r.trackingCode}-transcript.pdf`);else setCheckoutError(result.error instanceof Error?result.error.message:'The completed transcript could not be downloaded.');}
  async function pay(){setCheckoutError('');try{const session=await checkout.mutateAsync({orderId:r.id});window.location.assign(session.checkoutUrl);}catch(e){setCheckoutError(e instanceof Error?e.message:'Checkout could not be started.');}}
  async function cancelUnpaid(){if(!window.confirm('Cancel this unpaid transcript request? This cannot be undone.'))return;setCheckoutError('');try{await cancel.mutateAsync({orderId:r.id});await qc.invalidateQueries({queryKey:getGetTranscriptRequestQueryKey(r.id)});await qc.invalidateQueries({queryKey:getGetRequestTimelineQueryKey(r.id)});await qc.invalidateQueries({queryKey:getListMyRequestsQueryKey()});await qc.invalidateQueries({queryKey:getGetDashboardSummaryQueryKey()});}catch(e){setCheckoutError(e instanceof Error?e.message:'This request could not be cancelled.');}}
  const steps=['paid','verifying','processing',r.deliveryMethod==='courier'?'dispatched':'collected','completed'];
  return <PortalFrame><main className="page-content"><Link href="/app" className="back-link" data-testid="link-tracking-back"><ArrowLeft size={15}/> Back to overview</Link><PageHeading eyebrow="REQUEST TRACKING" heading={recordTypeLabel(r.transcriptType)} sub={<span className="tracking-sub">Tracking code <b>{r.trackingCode}</b> · Submitted {date(r.createdAt)}</span>} action={<Status value={r.status}/>}/>
    {paymentReference&&paymentVerification.isLoading&&<div className="setup-notice" role="status"><Clock3 size={17}/> Verifying your payment securely with Paystack…</div>}
    {paymentReference&&paymentVerification.isError&&<div className="form-error" role="alert">{paymentVerification.error instanceof Error?paymentVerification.error.message:'Payment verification could not be completed. Refresh this page to try again.'}</div>}
    {paymentVerification.data?.needsAttention&&<div className="form-error" role="alert">Paystack confirmed payment, but this request has already changed status. Contact the administrator before paying again.</div>}
    {paymentVerification.data?.paymentStatus==='succeeded'&&!paymentVerification.data.needsAttention&&<div className="notice-strip" role="status"><CheckCircle2 size={16}/> Payment confirmed. Your request has entered the university workflow.</div>}
    <section className={`status-guidance status-guidance-${r.status}`} aria-label="What this status means" data-testid="status-guidance">
      <span className="status-guidance-icon">{r.status===RequestStatus.issue?<CircleHelp size={19}/>:r.status===RequestStatus.completed?<CheckCircle2 size={19}/>:<Activity size={19}/>}</span>
      <div><span className="status-guidance-label">WHAT THIS MEANS</span><h2>{guidance.heading}</h2><p>{guidance.message}</p><strong>{guidance.nextStep}</strong></div>
    </section>
    {r.status==='awaiting_payment'&&<div className="payment-banner"><WalletCards size={21}/><div><b>Payment is the next step</b><span>Complete checkout to send your request to university staff.</span></div><button className="button button-primary" onClick={pay} disabled={checkout.isPending||cancel.isPending} data-testid="button-pay-request">{checkout.isPending?'Opening checkout…':`Pay ${currency(r.totalGhs)}`} <ArrowRight size={15}/></button><button className="button button-soft" onClick={cancelUnpaid} disabled={checkout.isPending||cancel.isPending} data-testid="button-cancel-request">{cancel.isPending?'Cancelling…':'Cancel request'}</button></div>}
    {r.status==='issue'&&<div className="issue-banner"><CircleHelp size={20}/><div><b>We need a little more from you</b><span>{r.issueReason||'Please contact the university service desk for next steps.'}</span></div></div>}
     {checkoutError&&<div className="form-error">{checkoutError}</div>}
     {r.status===RequestStatus.completed&&r.deliveryMethod===DeliveryMethod.digital&&r.transcriptObjectPath&&<button className="button button-primary transcript-download" onClick={downloadTranscript} disabled={transcriptFile.isFetching} data-testid="button-download-transcript">{transcriptFile.isFetching?'Preparing secure download…':'Download completed transcript'} <ArrowUpRight size={15}/></button>}
    <div className="tracking-grid"><section className="panel timeline-panel"><div className="panel-heading"><div><div className="eyebrow eyebrow-dark">UNIVERSITY WORKFLOW</div><h2>Progress & updates</h2></div><span className="audit-label"><ShieldCheck size={14}/> Auditable timeline</span></div>
      {timeline.isLoading?<div className="timeline-skeleton"><i/><i/><i/></div>:timeline.isError?<InlineError retry={()=>timeline.refetch()}/>:timeline.data?.length?<div className="timeline">{timeline.data.map((entry,i)=><div className={`timeline-entry ${i===timeline.data!.length-1?'latest':''}`} key={entry.id} data-testid={`timeline-entry-${entry.id}`}><span className="timeline-dot">{i===timeline.data!.length-1?<Check size={13}/>:null}</span><div><div className="timeline-title">{entry.previousStatus===null?'Request submitted':title(entry.status)}<span>{title(entry.actorRole)}</span></div>{entry.previousStatus!==null&&<div className="timeline-transition">{title(entry.previousStatus)} <ArrowRight size={11}/> {title(entry.status)}</div>}{entry.note&&<p>{entry.note}</p>}<small>{new Date(entry.createdAt).toLocaleString('en-GH',{dateStyle:'medium',timeStyle:'short'})}</small></div></div>)}</div>:<div className="quote-placeholder">Workflow updates will appear here.</div>}
    </section><aside className="panel details-panel"><div className="eyebrow eyebrow-dark">REQUEST SUMMARY</div><h2>At a glance</h2><Detail label="Student" value={r.studentName}/><Detail label="Index number" value={r.studentIndex}/><Detail label="Programme" value={r.programme}/><Detail label="Copies" value={String(r.copyCount)}/><Detail label="Delivery" value={title(r.deliveryMethod)}/>{r.expectedDaysMin!==null&&r.expectedDaysMax!==null&&<Detail label="Estimated turnaround" value={`${r.expectedDaysMin}–${r.expectedDaysMax} working days`} />}{r.deliveryMethod===DeliveryMethod.courier&&(r.courierName||r.courierTrackingNumber||r.deliveryCity||r.deliveryAddress)&&<><div className="detail-divider"/><div className="eyebrow eyebrow-dark">COURIER DELIVERY</div>{r.courierName&&<Detail label="Courier" value={r.courierName} />}{r.courierTrackingNumber&&<Detail label="Tracking number" value={r.courierTrackingNumber} />}{r.deliveryCity&&<Detail label="City" value={r.deliveryCity} />}{r.deliveryAddress&&<Detail label="Delivery address" value={r.deliveryAddress} />}</>}<div className="detail-divider"/><Detail label="Service fee" value={currency(r.serviceFeeGhs)}/><Detail label="Delivery fee" value={currency(r.deliveryFeeGhs)}/><Detail label="Total" value={currency(r.totalGhs)} bold/><p className="private-reminder"><LockKeyhole size={14}/> Your submitted documents are not shown here.</p></aside></div>
  </main></PortalFrame>;
}
function Detail({label,value,bold=false}:{label:string;value:string;bold?:boolean}) { return <div className={`detail-row ${bold?'detail-bold':''}`}><span>{label}</span><b>{value}</b></div>; }
function AdminOverview() {
  const q = useGetAdminDashboard({
    query: {
      queryKey: getGetAdminDashboardQueryKey(),
      refetchInterval: 60_000,
    },
  });
  const [active, setActive] = useState<TranscriptRequest | null>(null);
  const workflowStatuses = [
    'awaiting_payment',
    'paid',
    'verifying',
    'processing',
    'collected',
    'dispatched',
  ] as const;

  return <PortalFrame><main className="page-content admin-page admin-dashboard-page">
    <section className="admin-hero">
      <div className="admin-hero-copy"><div className="admin-kicker"><span className="admin-kicker-dot"/>ADMINISTRATOR WORKSPACE</div><h1>Operations overview</h1><p>Monitor request progress, turnaround, and items that need attention.</p></div>
      <div className="admin-dashboard-actions"><Link href="/staff/queue" className="button admin-hero-action" data-testid="link-admin-queue"><FileCheck2 size={16}/> Open work queue <ArrowRight size={15}/></Link><Link href="/admin/pricing" className="button admin-dashboard-secondary" data-testid="link-admin-settings"><WalletCards size={16}/> Pricing &amp; settings</Link></div>
    </section>
    {q.isLoading?<div className="admin-overview-cards">{[1,2,3,4].map((n)=><div className="skeleton admin-dashboard-skeleton" key={n}/>)}</div>:q.isError?<InlineError retry={()=>q.refetch()}/>:q.data?<>
      <div className="admin-overview-cards" aria-label="System request totals">
        <div className="admin-overview-card"><span className="admin-overview-icon"><FileText size={18}/></span><span><small>All requests</small><b>{q.data.totalRequests}</b></span></div>
        <div className="admin-overview-card"><span className="admin-overview-icon admin-overview-icon-gold"><Clock3 size={18}/></span><span><small>Active requests</small><b>{q.data.activeRequests}</b></span></div>
        <div className="admin-overview-card"><span className="admin-overview-icon admin-overview-icon-alert"><AlertTriangle size={18}/></span><span><small>Overdue</small><b>{q.data.overdueCount}</b></span></div>
        <div className="admin-overview-card"><span className="admin-overview-icon admin-overview-icon-complete"><CheckCircle2 size={18}/></span><span><small>Completed</small><b>{q.data.completedRequests}</b></span></div>
      </div>
      <section className="admin-section-shell admin-flow-shell">
        <div className="admin-section-heading"><div><span className="admin-section-kicker">REQUEST LIFECYCLE</span><h2>Live status breakdown</h2><p>Current volume across the request workflow.</p></div><span className="admin-live-pill"><i/> Refreshes every minute</span></div>
        <div className="admin-flow-grid">{workflowStatuses.map((status)=>{
          const count = q.data.statusCounts[status];
          const proportion = q.data.totalRequests ? Math.round(count / q.data.totalRequests * 100) : 0;
          return <div className="admin-flow-item" key={status}><div className="admin-flow-label"><span>{title(status)}</span><b>{count}</b></div><div className="admin-flow-track"><i style={{width:`${proportion}%`}}/></div></div>;
        })}<div className="admin-flow-item admin-flow-issue"><div className="admin-flow-label"><span>Issues on hold</span><b>{q.data.issueRequests}</b></div><p>Remain visible here while requiring admin attention.</p></div></div>
      </section>
      <div className="admin-dashboard-columns">
        <section className="admin-section-shell admin-attention-shell">
          <div className="admin-section-heading"><div><span className="admin-section-kicker">TURNAROUND WATCH</span><h2>Overdue requests</h2><p>Overdue after the maximum working-day window from first entering processing. Weekends are excluded, public holidays are not; requests with issues remain on the clock.</p></div><span className="admin-count-badge">{q.data.overdueCount}</span></div>
          {q.data.overdueRequests.length?<div className="admin-dashboard-list">{q.data.overdueRequests.map(({request,processingStartedAt})=><div className="admin-dashboard-row" key={request.id}><span className="admin-dashboard-row-icon admin-dashboard-row-overdue"><AlertTriangle size={17}/></span><div className="admin-dashboard-row-main"><b>{request.trackingCode}</b><small>{request.studentName} · {request.studentIndex}</small><small>Processing since {date(processingStartedAt)} · {recordTypeLabel(request.transcriptType)}</small></div><Status value={request.status}/><button className="button button-quiet" onClick={()=>setActive(request)} data-testid={`button-review-overdue-${request.id}`}>Review <ArrowRight size={14}/></button></div>)}</div>:<div className="admin-dashboard-empty"><span><CheckCircle2 size={19}/></span><div><b>No overdue requests</b><p>Requests still within their processing window will appear here.</p></div></div>}
        </section>
        <section className="admin-section-shell admin-recent-shell">
          <div className="admin-section-heading"><div><span className="admin-section-kicker">LATEST ACTIVITY</span><h2>Recent requests</h2><p>Most recently submitted across all applicants.</p></div></div>
          {q.data.recentRequests.length?<div className="admin-dashboard-list">{q.data.recentRequests.map((request)=><div className="admin-dashboard-row" key={request.id}><span className="admin-dashboard-row-icon"><FileText size={17}/></span><div className="admin-dashboard-row-main"><b>{request.trackingCode}</b><small>{request.studentName} · {request.studentIndex}</small><small>{recordTypeLabel(request.transcriptType)} · {date(request.createdAt)}</small></div><Status value={request.status}/><button className="button button-quiet" onClick={()=>setActive(request)} data-testid={`button-review-recent-${request.id}`}>Review <ArrowRight size={14}/></button></div>)}</div>:<div className="admin-dashboard-empty"><span><FileText size={19}/></span><div><b>No requests yet</b><p>New applicant requests will appear here.</p></div></div>}
        </section>
      </div>
    </>:<InlineError retry={()=>q.refetch()}/>}
    {active&&<QueueReview request={active} onClose={()=>setActive(null)}/>}
  </main></PortalFrame>;
}

function StaffQueue() {
  const [search,setSearch]=useState('');const [status,setStatus]=useState<RequestStatus|''>('');const [deliveryMethod,setDeliveryMethod]=useState<DeliveryMethod|''>('');const queueFilters={search:search||undefined,status:status||undefined,deliveryMethod:deliveryMethod||undefined};const q=useListStaffQueue(queueFilters,{query:{queryKey:getListStaffQueueQueryKey(queueFilters),refetchInterval:60_000}});const [active,setActive]=useState<TranscriptRequest|null>(null);
  return <PortalFrame><main className="page-content admin-page admin-queue-page">
    <section className="admin-hero">
      <div className="admin-hero-copy"><div className="admin-kicker"><span className="admin-kicker-dot"/>ADMINISTRATOR WORKSPACE</div><h1>Request queue</h1><p>Review requests, record decisions, and keep university processing moving.</p></div>
      <Link href="/admin/pricing" className="button admin-hero-action" data-testid="link-admin-pricing"><WalletCards size={16}/> Pricing &amp; settings <ArrowRight size={15}/></Link>
    </section>
    <div className="admin-overview-cards" aria-label="Queue overview">
      <div className="admin-overview-card"><span className="admin-overview-icon"><FileCheck2 size={18}/></span><span><small>Matching requests</small><b>{q.isLoading?'—':q.data?.length??0}</b></span></div>
      <div className="admin-overview-card"><span className="admin-overview-icon admin-overview-icon-gold"><Clock3 size={18}/></span><span><small>Queue refresh</small><b>Every minute</b></span></div>
      <div className="admin-overview-card"><span className="admin-overview-icon"><ShieldCheck size={18}/></span><span><small>Access</small><b>Private &amp; authorized</b></span></div>
    </div>
    <section className="admin-section-shell">
      <div className="admin-section-heading"><div><span className="admin-section-kicker">PROCESSING</span><h2>Transcript requests</h2><p>Search and filter the university request queue.</p></div><span className="admin-live-pill"><i/> Live queue</span></div>
      <div className="queue-tools"><label className="search-field"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search tracking code, index or name" data-testid="input-queue-search"/></label><label className="filter-select"><span>Status</span><select value={status} onChange={e=>setStatus(e.target.value as RequestStatus|'')} data-testid="select-queue-status"><option value="">All statuses</option>{Object.values(RequestStatus).filter(s=>s!=='awaiting_payment').map(s=><option key={s} value={s}>{title(s)}</option>)}</select><ChevronDown size={15}/></label><label className="filter-select"><span>Delivery</span><select value={deliveryMethod} onChange={e=>setDeliveryMethod(e.target.value as DeliveryMethod|'')} data-testid="select-queue-delivery"><option value="">All methods</option>{Object.values(DeliveryMethod).map(method=><option key={method} value={method}>{title(method)}</option>)}</select><ChevronDown size={15}/></label></div>
    <section className="panel queue-panel"><div className="queue-head"><span>REQUEST</span><span>STUDENT</span><span>SUBMITTED</span><span>STATUS</span><span></span></div>
      {q.isLoading?<div className="queue-loading">{[1,2,3].map(n=><div className="skeleton queue-skeleton-row" key={n}/>)}</div>:q.isError?<InlineError retry={()=>q.refetch()}/>:q.data?.length?<div className="queue-list">{q.data.map(r=><div className="queue-row" key={r.id} data-testid={`queue-row-${r.id}`}><div><b>{r.trackingCode}</b><small>{recordTypeLabel(r.transcriptType)} · {r.copyCount} copies · {title(r.deliveryMethod)}</small></div><div><b>{r.studentName}</b><small>{r.studentIndex}</small></div><span>{date(r.createdAt)}</span><Status value={r.status}/><button className="button button-quiet" onClick={()=>setActive(r)} data-testid={`button-review-${r.id}`}>Review <ArrowRight size={14}/></button></div>)}</div>:<div className="empty-compact"><span className="empty-icon"><FileCheck2/></span><h3>Queue is clear</h3><p>There are no paid transcript requests matching these filters.</p><button className="button button-soft" onClick={()=>{setSearch('');setStatus('');setDeliveryMethod('');}} data-testid="button-clear-filters">Clear filters <X size={15}/></button></div>}
    </section></section>
    {active&&<QueueReview request={active} onClose={()=>setActive(null)}/>}
  </main></PortalFrame>;
}
function QueueReview({request:r,onClose}:{request:TranscriptRequest;onClose:()=>void}) {
  const update=useUpdateRequestStatus();const requestUpload=useRequestUploadUrl();const adminCancel=useAdminCancelTranscriptRequest();const refundRequest=useRefundTranscriptRequest();const qc=useQueryClient();const summary=useGetDashboardSummary();const timeline=useGetRequestTimeline(r.id);
  const [currentStatus,setCurrentStatus]=useState(r.status);
  const [next,setNext]=useState<RequestStatus|''>('');const [note,setNote]=useState('');const [courier,setCourier]=useState(r.courierName||'');const [tracking,setTracking]=useState(r.courierTrackingNumber||'');const [transcriptPath,setTranscriptPath]=useState(r.transcriptObjectPath||'');const [uploading,setUploading]=useState(false);const [error,setError]=useState('');
  const privatePath=r.identityObjectPath.replace(/^\/objects\//,'');
  const file=useGetPrivateDocument(privatePath,{query:{queryKey:getGetPrivateDocumentQueryKey(privatePath),enabled:false}});
  const supportingPath=r.supportingObjectPath?.replace(/^\/objects\//,'')??'';
  const supportingFile=useGetPrivateDocument(supportingPath,{query:{queryKey:getGetPrivateDocumentQueryKey(supportingPath),enabled:false}});
  const lastEvent=timeline.data?.at(-1);const previous=lastEvent?.status===RequestStatus.issue?lastEvent.previousStatus??undefined:undefined;
  const options=currentStatus===r.status?nextStatuses(r,previous,summary.data?.role==='admin'):[];
  const isAdmin=summary.data?.role==='admin';
  const canAdminCancel=isAdmin&&['paid','verifying','processing','collected','dispatched','issue'].includes(currentStatus);
  const canAdminRefund=isAdmin&&(currentStatus==='cancelled'||currentStatus==='issue');
  const dialogRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    const previousOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    const dialog=dialogRef.current;
    const focusables=()=>Array.from(dialog?.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],[tabindex]:not([tabindex="-1"])')??[]).filter(el=>!el.hasAttribute('disabled'));
    focusables()[0]?.focus();
    function onKeyDown(e:KeyboardEvent){
      if(e.key==='Escape'){e.preventDefault();onClose();return;}
      if(e.key!=='Tab')return;
      const items=focusables();if(!items.length)return;
      const first=items[0],last=items[items.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    }
    document.addEventListener('keydown',onKeyDown);
    return()=>{document.body.style.overflow=previousOverflow;document.removeEventListener('keydown',onKeyDown);};
  },[onClose]);
  async function download(){const result=await file.refetch();if(result.data instanceof Blob)triggerBlobDownload(result.data,`${r.trackingCode}-identity-document`);else setError(result.error instanceof Error?result.error.message:'The identity document could not be opened.');}
  async function downloadSupporting(){const result=await supportingFile.refetch();if(result.data instanceof Blob)triggerBlobDownload(result.data,`${r.trackingCode}-supporting-document`);else setError(result.error instanceof Error?result.error.message:'The supporting document could not be opened.');}
  async function uploadTranscript(uploaded:File){
    if(uploaded.size>20*1024*1024||(!uploaded.type.toLowerCase().includes('pdf')&&!uploaded.name.toLowerCase().endsWith('.pdf'))){setError('Choose a PDF file up to 20 MB.');return;}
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
      await qc.invalidateQueries({queryKey:getListStaffQueueQueryKey()});await qc.invalidateQueries({queryKey:getGetDashboardSummaryQueryKey()});await qc.invalidateQueries({queryKey:getGetAdminDashboardQueryKey()});await qc.invalidateQueries({queryKey:getGetTranscriptRequestQueryKey(r.id)});await qc.invalidateQueries({queryKey:getGetRequestTimelineQueryKey(r.id)});onClose();
    }catch(e){setError(e instanceof Error?e.message:'Status update failed.');}
  }
  async function cancelAsAdmin(){
    if(!window.confirm('Cancel this paid request? You can then request a refund through Paystack.'))return;
    setError('');
    try{
      const result=await adminCancel.mutateAsync({orderId:r.id});
      setCurrentStatus(result.requestStatus);
      await qc.invalidateQueries({queryKey:getListStaffQueueQueryKey()});await qc.invalidateQueries({queryKey:getGetDashboardSummaryQueryKey()});await qc.invalidateQueries({queryKey:getGetAdminDashboardQueryKey()});await qc.invalidateQueries({queryKey:getGetTranscriptRequestQueryKey(r.id)});await qc.invalidateQueries({queryKey:getGetRequestTimelineQueryKey(r.id)});
    }catch(e){setError(e instanceof Error?e.message:'The request could not be cancelled.');}
  }
  async function refundAsAdmin(){
    if(!window.confirm('Submit a full refund request to Paystack?'))return;
    setError('');
    try{
      const result=await refundRequest.mutateAsync({orderId:r.id});
      setCurrentStatus(result.requestStatus);
      await qc.invalidateQueries({queryKey:getListStaffQueueQueryKey()});await qc.invalidateQueries({queryKey:getGetDashboardSummaryQueryKey()});await qc.invalidateQueries({queryKey:getGetAdminDashboardQueryKey()});await qc.invalidateQueries({queryKey:getGetTranscriptRequestQueryKey(r.id)});await qc.invalidateQueries({queryKey:getGetRequestTimelineQueryKey(r.id)});
      if(result.status==='refund_pending')setError('Paystack accepted the refund request. The request will be marked refunded when Paystack confirms settlement.');
    }catch(e){setError(e instanceof Error?e.message:'The refund could not be confirmed. Check the Paystack dashboard before retrying.');}
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={e=>e.target===e.currentTarget&&onClose()}>
    <section className="review-modal admin-review-modal" role="dialog" aria-modal="true" aria-label="Review transcript request" ref={dialogRef}>
      <header><div><div className="eyebrow eyebrow-dark">REQUEST REVIEW</div><h2>{r.trackingCode}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close review"><X/></button></header>
      <div className="review-modal-scroll">
        <div className="review-status"><Status value={currentStatus}/><span>Received {date(r.createdAt)}</span></div>
        <div className="detail-row"><span>Student</span><b>{r.studentName}</b></div><div className="detail-row"><span>Index number</span><b>{r.studentIndex}</b></div><div className="detail-row"><span>Programme</span><b>{r.programme}</b></div><div className="detail-row"><span>Certification type</span><b>{certificationTypeLabel(r.studentCategory)}</b></div><div className="detail-row"><span>Education status</span><b>{educationStatusLabel(r.educationStatus)}</b></div><div className="detail-row"><span>Reason</span><b className="wrap-value">{r.reason}</b></div><div className="detail-row"><span>Total paid</span><b>{currency(r.totalGhs)}</b></div>
        <div className="detail-row"><span>Record type</span><b>{recordTypeLabel(r.transcriptType)}</b></div><div className="detail-row"><span>Copies</span><b>{r.copyCount}</b></div><div className="detail-row"><span>Delivery method</span><b>{title(r.deliveryMethod)}</b></div>{r.deliveryRegion&&<div className="detail-row"><span>Delivery region</span><b>{r.deliveryRegion}</b></div>}<div className="detail-row"><span>Phone</span><b>{r.phone}</b></div>{r.department&&<div className="detail-row"><span>Department</span><b>{r.department}</b></div>}<div className="detail-row"><span>Admission year</span><b>{r.admissionYear}</b></div>{r.completionYear!==null&&<div className="detail-row"><span>Completion year</span><b>{r.completionYear}</b></div>}{r.transcriptType==='foreign_transcript'&&<><div className="detail-row"><span>Receiving institution</span><b>{r.foreignInstitution}</b></div><div className="detail-row"><span>Destination country</span><b>{r.foreignCountry}</b></div></>}{r.deliveryMethod===DeliveryMethod.courier&&<><div className="detail-row"><span>Recipient name</span><b>{r.recipientName}</b></div><div className="detail-row"><span>Recipient phone</span><b>{r.recipientPhone}</b></div><div className="detail-row"><span>Delivery city</span><b>{r.deliveryCity}</b></div><div className="detail-row"><span>Delivery address</span><b className="wrap-value">{r.deliveryAddress}</b></div></>}{(r.courierName||r.courierTrackingNumber)&&<><div className="detail-row"><span>Courier</span><b>{r.courierName}</b></div><div className="detail-row"><span>Tracking number</span><b>{r.courierTrackingNumber}</b></div></>}{r.issueReason&&<div className="detail-row"><span>Issue note</span><b className="wrap-value">{r.issueReason}</b></div>}
        <div className="private-file-row"><div><FileLock2 size={18}/><span><b>Identity document</b><small>Private, authorized access only</small></span></div><button className="button button-soft" onClick={download} disabled={file.isFetching} data-testid="button-private-document">{file.isFetching?'Loading…':'Open securely'} <ArrowUpRight size={14}/></button></div>
        {supportingPath&&<div className="private-file-row"><div><FileLock2 size={18}/><span><b>Supporting document</b><small>Private, authorized access only</small></span></div><button className="button button-soft" onClick={downloadSupporting} disabled={supportingFile.isFetching} data-testid="button-supporting-document">{supportingFile.isFetching?'Loading…':'Open securely'} <ArrowUpRight size={14}/></button></div>}
        <form className="status-form" onSubmit={save}>
          <h3>Record a workflow update</h3>
          {canAdminCancel&&<button type="button" className="button button-soft" onClick={cancelAsAdmin} disabled={adminCancel.isPending||refundRequest.isPending} data-testid="button-admin-cancel">{adminCancel.isPending?'Cancelling…':'Cancel paid request'}</button>}
          {canAdminRefund&&<button type="button" className="button button-soft" onClick={refundAsAdmin} disabled={refundRequest.isPending||adminCancel.isPending} data-testid="button-admin-refund">{refundRequest.isPending?'Requesting refund…':'Request Paystack refund'}</button>}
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
  const pricing=useGetAdminPricing();const staffAccounts=useListStaffAccounts();const updateService=useUpdateServicePricing();const updateRate=useUpdateDeliveryRate();const createRate=useCreateDeliveryRate();const assign=useAssignStaffRole();const updateStaff=useUpdateStaffRole();const qc=useQueryClient();const [notice,setNotice]=useState('');const [email,setEmail]=useState('');
  async function saveService(type:string,form:FormEvent<HTMLFormElement>){form.preventDefault();const d=new FormData(form.currentTarget);try{await updateService.mutateAsync({transcriptType:type as TranscriptTypeValue,data:{priceGhs:Number(d.get('price')),expectedDaysMin:Number(d.get('min')),expectedDaysMax:Number(d.get('max')),active:d.get('active')==='on'}});await qc.invalidateQueries({queryKey:getGetAdminPricingQueryKey()});await qc.invalidateQueries({queryKey:getListTranscriptServicesQueryKey()});setNotice('Service pricing saved.');}catch(e){setNotice(e instanceof Error?e.message:'Price update failed.');}}
  async function saveRate(regionKey:string,form:FormEvent<HTMLFormElement>){form.preventDefault();const d=new FormData(form.currentTarget);try{await updateRate.mutateAsync({regionKey,data:{regionName:String(d.get('name')),feeGhs:Number(d.get('fee')),expectedDaysMin:Number(d.get('min')),expectedDaysMax:Number(d.get('max')),active:d.get('active')==='on'}});await qc.invalidateQueries({queryKey:getGetAdminPricingQueryKey()});setNotice('Delivery rate saved.');}catch(e){setNotice(e instanceof Error?e.message:'Delivery rate update failed.');}}
  async function addRate(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget;const d=new FormData(form);try{await createRate.mutateAsync({data:{regionKey:String(d.get('regionKey')).trim(),regionName:String(d.get('regionName')).trim(),feeGhs:Number(d.get('fee')),expectedDaysMin:Number(d.get('min')),expectedDaysMax:Number(d.get('max')),active:d.get('active')==='on'}});await qc.invalidateQueries({queryKey:getGetAdminPricingQueryKey()});form.reset();setNotice('Delivery region added.');}catch(err){setNotice(err instanceof Error?err.message:'Delivery region could not be added.');}}
  async function grantStaff(e:FormEvent){e.preventDefault();const currentAdmin=staffAccounts.data?.find(account=>account.role===AccountRole.admin);if(currentAdmin?.email&&currentAdmin.email.toLowerCase()!==email.trim().toLowerCase()&&!window.confirm('This transfers administrator and request-processing access to the new account. Your account will become an applicant. Continue?'))return;try{await assign.mutateAsync({data:{email,role:AccountRole.admin}});setEmail('');await qc.invalidateQueries({queryKey:getListStaffAccountsQueryKey()});setNotice('Unified administrator access assigned. The previous administrator is now an applicant.');}catch(err){setNotice(err instanceof Error?err.message:'Administrator access could not be assigned.');}}
  async function saveStaffRole(clerkUserId:string,role:string){try{await updateStaff.mutateAsync({clerkUserId,data:{role:role as typeof AccountRole.applicant|typeof AccountRole.admin}});await qc.invalidateQueries({queryKey:getListStaffAccountsQueryKey()});setNotice(role===AccountRole.applicant?'Staff access removed. The account remains an applicant.':'Unified administrator access retained.');}catch(err){setNotice(err instanceof Error?err.message:'Administrator role could not be updated.');}}
  if(pricing.isLoading||staffAccounts.isLoading)return <PortalFrame><LoadingPage/></PortalFrame>;
  if(pricing.isError)return <PortalFrame><ErrorPage retry={()=>pricing.refetch()}/></PortalFrame>;
  if(staffAccounts.isError)return <PortalFrame><ErrorPage retry={()=>staffAccounts.refetch()}/></PortalFrame>;
  const services=pricing.data?.services??[];
  const deliveryRates=pricing.data?.deliveryRates??[];
  const activeServices=services.filter(service=>service.active).length;
  const activeDeliveryRegions=deliveryRates.filter(rate=>rate.active).length;
  const configuredServices=services.filter(service=>service.priceGhs!==null&&service.expectedDaysMin!==null&&service.expectedDaysMax!==null).length;
  return <PortalFrame><main className="page-content admin-page admin-pricing-page">
    <section className="admin-hero">
      <div className="admin-hero-copy"><div className="admin-kicker"><span className="admin-kicker-dot"/>ADMINISTRATOR SETTINGS</div><h1>Services &amp; pricing</h1><p>Manage official service fees, delivery estimates, and administrator access.</p></div>
      <Link href="/staff/queue" className="button admin-hero-action" data-testid="link-admin-queue"><FileCheck2 size={16}/> Open request queue <ArrowRight size={15}/></Link>
    </section>
    <div className="admin-overview-cards admin-pricing-overview" aria-label="Pricing configuration overview">
      <div className="admin-overview-card"><span className="admin-overview-icon"><FileText size={18}/></span><span><small>Services available</small><b>{activeServices} <em>of {services.length} active</em></b></span></div>
      <div className="admin-overview-card"><span className="admin-overview-icon admin-overview-icon-gold"><CheckCircle2 size={18}/></span><span><small>Services configured</small><b>{configuredServices} <em>of {services.length} priced</em></b></span></div>
      <div className="admin-overview-card"><span className="admin-overview-icon"><Truck size={18}/></span><span><small>Delivery regions</small><b>{activeDeliveryRegions} <em>active of {deliveryRates.length}</em></b></span></div>
    </div>
    {notice&&<div className="notice-strip"><CheckCircle2 size={16}/>{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss notice"><X size={15}/></button></div>}
    <section className="panel pricing-panel"><div className="panel-heading"><div><div className="eyebrow eyebrow-dark">TRANSCRIPT SERVICES</div><h2>Service pricing</h2><p className="admin-panel-description">Set the cost and expected working-day range for every official record.</p></div><span className="count-chip">{pricing.data?.services.length??0} services</span></div><div className="pricing-list">{pricing.data?.services.map(service=><form className="pricing-row" key={service.type} onSubmit={e=>saveService(service.type,e)} data-testid={`pricing-service-${service.type}`}><div className="pricing-name"><b>{service.name}</b><small>{service.priceGhs===null||service.expectedDaysMin===null||service.expectedDaysMax===null?'Pricing or turnaround not configured':`${currency(service.priceGhs)} · ${service.expectedDaysMin}–${service.expectedDaysMax} working days`}</small><code>{service.type}</code></div><label className="mini-field">Price (GHS)<input name="price" type="number" min="0" step="0.01" defaultValue={service.priceGhs??''} placeholder="Not configured" required/></label><label className="mini-field">Min days<input name="min" type="number" min="1" defaultValue={service.expectedDaysMin??''} placeholder="Not set" required/></label><label className="mini-field">Max days<input name="max" type="number" min="1" defaultValue={service.expectedDaysMax??''} placeholder="Not set" required/></label><label className="active-check"><input name="active" type="checkbox" defaultChecked={service.active}/> Active</label><button className="button button-soft" disabled={updateService.isPending} data-testid={`button-save-service-${service.type}`}>Save</button></form>)}</div></section>
    <section className="panel pricing-panel delivery-pricing"><div className="panel-heading"><div><div className="eyebrow eyebrow-dark">COURIER SERVICE</div><h2>Delivery rates</h2></div></div><div className="pricing-list">{pricing.data?.deliveryRates.map(rate=><form className="pricing-row" key={rate.regionKey} onSubmit={e=>saveRate(rate.regionKey,e)} data-testid={`pricing-rate-${rate.regionKey}`}><div className="pricing-name"><b>{rate.regionName}</b><small>Region key · {rate.regionKey}</small></div><label className="mini-field">Region name<input name="name" defaultValue={rate.regionName} required/></label><label className="mini-field">Fee (GHS)<input name="fee" type="number" min="0" step="0.01" defaultValue={rate.feeGhs} required/></label><label className="mini-field">Min days<input name="min" type="number" min="1" defaultValue={rate.expectedDaysMin??''} placeholder="Not set" required/></label><label className="mini-field">Max days<input name="max" type="number" min="1" defaultValue={rate.expectedDaysMax??''} placeholder="Not set" required/></label><label className="active-check"><input name="active" type="checkbox" defaultChecked={rate.active}/> Active</label><button className="button button-soft" disabled={updateRate.isPending} data-testid={`button-save-rate-${rate.regionKey}`}>Save</button></form>)}</div>
      <form className="new-rate-form" onSubmit={addRate} data-testid="form-add-delivery-region"><h3>Add delivery region</h3><div className="new-rate-fields"><label className="mini-field">Region key<input name="regionKey" minLength={2} maxLength={80} required placeholder="e.g. western-north"/></label><label className="mini-field">Region name<input name="regionName" minLength={2} maxLength={80} required placeholder="Region name"/></label><label className="mini-field">Fee (GHS)<input name="fee" type="number" min="0" step="0.01" required placeholder="0.00"/></label><label className="mini-field">Min days<input name="min" type="number" min="1" required placeholder="1"/></label><label className="mini-field">Max days<input name="max" type="number" min="1" required placeholder="3"/></label><label className="active-check"><input name="active" type="checkbox" defaultChecked/> Active</label><button className="button button-primary" disabled={createRate.isPending} data-testid="button-add-delivery-region">{createRate.isPending?'Adding…':'Add region'} <ArrowRight size={14}/></button></div></form>
    </section>
     <section className="staff-access"><div><div className="eyebrow">UNIFIED STAFF ACCESS</div><h2>Administrator</h2><p>The sole administrator manages pricing, delivery settings, and the request-processing queue.</p></div><form onSubmit={grantStaff}><label className="field"><span>Registered staff email</span><input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="university staff email" data-testid="input-admin-email"/></label><button className="button button-gold" disabled={assign.isPending} data-testid="button-grant-admin">{assign.isPending?'Updating…':'Assign unified administrator'} <ArrowRight size={15}/></button></form></section>
     <section className="panel pricing-panel staff-accounts-panel"><div className="panel-heading"><div><div className="eyebrow eyebrow-dark">CURRENT ASSIGNMENT</div><h2>Manage administrator</h2></div><span className="count-chip">{staffAccounts.data?.length??0} of 1</span></div><p className="field-hint">There is one unified administrator. Assigning a new administrator transfers both settings and request-processing access; the previous administrator becomes an applicant. You cannot remove your own access here.</p><div className="pricing-list">{staffAccounts.data?.length?staffAccounts.data.map(account=><form className="pricing-row staff-role-row" key={account.clerkUserId} onSubmit={e=>{e.preventDefault();const role=String(new FormData(e.currentTarget).get('role'));void saveStaffRole(account.clerkUserId,role);}} data-testid={`staff-account-${account.clerkUserId}`}><div className="pricing-name"><b>{account.email??'Staff email unavailable'}</b><small>Current role · Unified administrator</small></div><label className="mini-field">Access role<select name="role" defaultValue={account.role}><option value={AccountRole.applicant}>Applicant · remove administrator access</option><option value={AccountRole.admin}>Unified administrator</option></select></label><button className="button button-soft" disabled={updateStaff.isPending} data-testid={`button-save-staff-role-${account.clerkUserId}`}>{updateStaff.isPending?'Saving…':'Save role'}</button></form>):<div className="empty-compact"><h3>No administrator assigned yet</h3><p>Sign in with the email configured as TTU_ADMIN_EMAIL to activate the first administrator account.</p></div>}</div></section>
  </main></PortalFrame>;
}
const clerkScreenshotAppearance = {
  theme: shadcn,
  cssLayerName: 'clerk',
  variables: {
    colorPrimary: '#173b58',
    colorForeground: '#173b58',
    colorMutedForeground: '#627684',
    colorDanger: '#a9443d',
    colorBackground: '#ffffff',
    colorInput: '#f4f2e9',
    colorInputForeground: '#173b58',
    colorNeutral: '#d9e0e5',
    fontFamily: 'DM Sans',
    borderRadius: '0.75rem',
  },
  elements: {
    rootBox: '!w-full !flex !justify-center',
    cardBox: '!bg-transparent !rounded-none !w-full !max-w-full !overflow-visible !shadow-none !p-0',
    card: '!shadow-none !border-0 !bg-transparent !rounded-none !p-0',
    header: '!hidden',
    logoBox: '!hidden',
    formFieldLabel: '!text-[#203b50] !font-semibold !text-xs !mb-1.5',
    formFieldInput: '!bg-[#f4f2e9] !border-[#dedbc9] !text-[#173b58] !rounded-[12px] !py-3 !px-4 !shadow-none focus:!border-[#d3ad57] focus:!bg-[#ffffff] focus:!ring-2 focus:!ring-[#d3ad57]/20',
    formButtonPrimary: '!bg-[#173b58] hover:!bg-[#245474] !text-[#fffdf7] !rounded-[12px] !py-3.5 !font-bold !text-sm !shadow-[0_4px_14px_rgba(23,59,88,0.2)] transition-all hover:!-translate-y-0.5',
    footerActionLink: '!text-[#173b58] hover:!text-[#ba9040] !font-bold hover:!underline',
    footerActionText: '!text-[#627684]',
    dividerRow: '!my-4',
    dividerLine: '!bg-[#dedbc9]',
    dividerText: '!text-[#627684] !text-xs !font-medium',
    socialButtonsBlockButton: 'font-semibold',
    identityPreviewText: '!text-[#173b58]',
    identityPreviewEditButton: '!text-[#173b58]',
    formFieldAction: '!text-[#627684] hover:!text-[#ba9040] !text-xs !font-medium',
    footer: '!hidden',
  },
};

function AuthScreen({ signup }: { signup: boolean }) {
  return (
    <main className="ttu-fs-auth-page">
      {/* LEFT: Full-height Institutional Hero Panel */}
      <aside className="ttu-fs-hero-panel">
        <div className="ttu-fs-campus-photo" aria-hidden="true">
          <img src={`${basePath}/campus-bg.jpg`} alt="" />
        </div>

        <div className="ttu-fs-hero-content">
          <Link href="/" className="ttu-fs-brand-stamp" aria-label="ScholarVault home">
            <img src={`${basePath}/scholarvault-auth-logo.png`} alt="ScholarVault" />
          </Link>

          <div className="ttu-fs-pitch">
            <div className="ttu-fs-eyebrow">YOUR NEXT CHAPTER STARTS HERE</div>
            <h1 className="ttu-fs-title">
              Keep your next step <span className="ttu-fs-highlight">moving forward.</span>
            </h1>
            <p className="ttu-fs-sub">
              Your official transcript, requested securely and delivered where opportunity takes you.
            </p>
            <div className="ttu-fs-opportunity-strip" aria-label="Ways your transcript can support your next step">
              <span className="ttu-fs-opportunity-label">READY FOR WHAT'S NEXT</span>
              <div className="ttu-fs-opportunity-items">
                <span><i><GraduationCap size={15} /></i> Further studies</span>
                <span><i><ArrowUpRight size={15} /></i> Career opportunities</span>
                <span><i><FileCheck2 size={15} /></i> Official records</span>
              </div>
            </div>
          </div>

          <div className="ttu-fs-hero-footer">
            <div className="ttu-fs-hero-assurance">
              <ShieldCheck size={16} />
              <span><strong>Your records stay protected.</strong><small>Handled through a secure university portal.</small></span>
            </div>
            <div className="ttu-fs-request-card">
              <div className="ttu-fs-request-heading">
                <span>FROM REQUEST TO DELIVERY</span>
                <span>01 / 03</span>
              </div>
              <div className="ttu-fs-request-steps">
                <span><i>01</i> Request</span>
                <span><i>02</i> Track</span>
                <span><i>03</i> Receive</span>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* RIGHT: Full-height Form Section */}
      <section className={`ttu-fs-form-panel${signup ? ' ttu-fs-signup-panel' : ''}`}>
        {/* Top navigation */}
        <header className="ttu-fs-form-nav">
          <Brand />
        </header>

        {/* Center Form Body */}
        <div className="ttu-fs-form-center">
          <div className="ttu-fs-form-content">
            <div className="ttu-fs-heading">
              <h2>{signup ? 'Create your account' : 'Welcome back'}</h2>
              <p>
                {signup
                  ? 'Register your student account to request and track transcripts.'
                  : 'Please sign in to access your transcript request dashboard.'}
              </p>
            </div>

            {/* Clerk Form Mount */}
            <div className="ttu-fs-clerk-mount">
              {signup ? (
                <SignUp
                  routing="path"
                  path={`${basePath}/sign-up`}
                  signInUrl={`${basePath}/sign-in`}
                  appearance={clerkScreenshotAppearance}
                />
              ) : (
                <SignIn
                  routing="path"
                  path={`${basePath}/sign-in`}
                  signUpUrl={`${basePath}/sign-up`}
                  appearance={clerkScreenshotAppearance}
                />
              )}
            </div>

            {/* Bottom Switch Link */}
            <div className="ttu-fs-bottom-switch">
              <span>{signup ? 'Already have an account?' : "Don't have an account?"}</span>
              <Link
                href={signup ? '/sign-in' : '/sign-up'}
                className="ttu-fs-switch-action"
                data-testid={signup ? 'link-to-signin' : 'link-to-signup'}
              >
                {signup ? 'Sign in' : 'Create account'} <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </div>

        <footer className="ttu-fs-form-footer">
          <span>© {new Date().getFullYear()} ScholarVault</span>
        </footer>
      </section>
    </main>
  );
}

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
    <Route path="/staff/queue" component={()=> <Protected role="admin"><StaffQueue/></Protected>}/>
    <Route path="/admin" component={()=> <Protected role="admin"><AdminOverview/></Protected>}/>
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
