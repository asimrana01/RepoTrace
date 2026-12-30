import { useEffect, useRef, useState } from 'react';
import {
  Activity, ArrowRight, ArrowUpRight, ArrowLeft, Boxes, Check, CirclePlay,
  GitCommitHorizontal, Plus, RotateCcw, X, LockKeyhole, Menu, Fingerprint, Timer, Workflow,
} from 'lucide-react';

// Recorded fixture results only. The public demo never fetches a user's builds or logs.
const examples = [
  {
    file: 'users.test.js', sha: '0d58587', times: [1310, 966, 872, -899, -1056],
    source: 'Local reproduction', url: 'https://github.com/asimrana01/Sample_Repo/tree/0d58587/test',
    verdict: 'Flaky', note: 'The same commit produced both outcomes. A single passing retry would have hidden the failure.',
  },
  {
    file: 'broken.test.js', sha: 'ce9a7bf', times: [-275, -270, -266, -262, -274],
    source: 'GitHub Actions', url: 'https://github.com/asimrana01/Sample_Repo/actions/runs/52590879549',
    verdict: 'Consistent failure', note: 'All five attempts failed. This intentionally broken test shows what a repeatable failure looks like.',
  },
];

function Brand() {
  return <a className="rt-brand" href="/" aria-label="ReproTrace home">
    <span><Activity size={24} strokeWidth={2.6} /></span>ReproTrace
  </a>;
}

function MarketingHeader() {
  const [open, setOpen] = useState(false);
  return <div className="rt-bar">
    <div className="rt-limit rt-top">
      <Brand />
      <div className={'rt-links' + (open ? ' rt-menu-open' : '')} onClick={() => setOpen(false)}>
        <a href="#problem">The problem</a>
        <a href="#how">How it works</a>
        <a href="#faq">FAQ</a>
      </div>
      <a className="rt-button rt-small" href="/login">Try now <ArrowUpRight size={16} /></a>
      <button className="rt-menu" onClick={() => setOpen(!open)} aria-label="Navigation" aria-expanded={open}>
        {open ? <X/> : <Menu/>}
      </button>
    </div>
  </div>;
}

// Five independent test environments, drawn back to front in isometric projection.
function TestStack() {
  const face = 'M-158 -9 L-18 -81 Q0 -90 18 -81 L158 -9 Q176 0 158 9 L18 81 Q0 90 -18 81 L-158 9 Q-176 0 -158 -9Z';
  const edge = 'M-167 0 Q-167 5 -158 9 L-18 81 Q0 90 18 81 L158 9 Q167 5 167 0 L167 22 Q167 27 158 32 L18 104 Q0 113 -18 104 L-158 32 Q-167 27 -167 22Z';
  return <svg className="rt-art" viewBox="0 0 650 550" role="img" aria-label="Five isolated reruns of the same test. The first three pass and the last two fail.">
    <defs>
      <linearGradient id="rt-face" x2="1" y2=".9">
        <stop stopColor="#faffff"/><stop offset=".48" stopColor="#d6fff2"/><stop offset="1" stopColor="#68e3bf"/>
      </linearGradient>
      <linearGradient id="rt-edge">
        <stop stopColor="#059372"/><stop offset=".03" stopColor="#13b28b"/><stop offset=".46" stopColor="#50e1ba"/>
        <stop offset=".51" stopColor="#20bc96"/><stop offset=".55" stopColor="#0c9a77"/><stop offset=".96" stopColor="#07735e"/><stop offset="1" stopColor="#0a9676"/>
      </linearGradient>
      <linearGradient id="rt-lid" x1="0" y1="0" x2=".77" y2="1">
        <stop stopColor="#20dba0"/><stop offset=".58" stopColor="#00b687"/><stop offset="1" stopColor="#008364"/>
      </linearGradient>
      <pattern id="rt-grid" width="82" height="42" patternUnits="userSpaceOnUse">
        <path d="M0 21 41 0 82 21 41 42Z" fill="none" stroke="#679987" strokeWidth=".7" opacity=".35"/>
      </pattern>
      <radialGradient id="rt-fade"><stop offset=".2" stopColor="white"/><stop offset="1" stopColor="white" stopOpacity="0"/></radialGradient>
      <mask id="rt-mask"><rect width="650" height="550" fill="url(#rt-fade)"/></mask>
      <filter id="rt-shadow" x="-60%" y="-100%" width="220%" height="300%"><feGaussianBlur stdDeviation="17"/></filter>
      <filter id="rt-blur" x="-30%" y="-50%" width="160%" height="220%"><feGaussianBlur stdDeviation="5"/></filter>
    </defs>
    <rect width="650" height="550" fill="url(#rt-grid)" mask="url(#rt-mask)" />
    <g fill="none" stroke="#409d84" strokeWidth="1.4" opacity=".55">
      {[[115,100],[530,78],[596,256],[88,300],[205,487],[481,465]].map(([x,y]) =>
        <path key={x} transform={`translate(${x} ${y})`} d="M-5 0 H5 M0 -5 V5"/>)}
      <path d="m28 382 170 87 116 -60M435 427l115-59 61 31M144 135l130 -67 93 48 126 -65" strokeDasharray="4 6"/>
    </g>
    <g transform="translate(325 407)"><path d={face} fill="#086952" opacity=".25" filter="url(#rt-shadow)" /></g>
    {[4,3,2,1,0].map(i => {
      const y = 135 + i * 60;
      const pass = i < 3;
      const side = i % 2 ? -1 : 1;
      const color = pass ? '#007958' : '#ca443d';
      return <g key={i} style={{'--i':i}}>
        <g transform={`translate(325 ${y})`}>
          <g className="rt-slab">
            <path d={edge} fill="url(#rt-edge)" stroke="#087f67" strokeWidth=".9"/>
            <path d={face} fill={i ? 'url(#rt-face)' : 'url(#rt-lid)'} stroke={i ? '#62bb9f' : '#008965'} strokeWidth="1.5"/>
            <path d={face} fill="none" transform="scale(.965)" stroke="white" opacity=".65"/>
            <path d="M-164 9 L-12 87 Q0 93 12 87 L164 9" fill="none" stroke="#b7ffed" opacity=".55"/>
            {i > 0 && <path d={face} transform="translate(0 -12) scale(.82)" fill="#006247" opacity=".34" filter="url(#rt-blur)" />}
            <g transform="matrix(1 .51 0 1 -142 30)">
              <rect x="0" y="-4" rx="4" width="35" height="8" fill="#00664b"/>
              <rect className="rt-light" x="2" y="-2.5" rx="3" width="31" height="5" fill={pass ? '#a9ff83' : '#ff8068'}/>
              {[0,1,2].map(n=><circle key={n} cx={47+n*9} cy="0" r="2.4" fill="#defff6"/>)}
            </g>
            <g transform="matrix(1 -.51 0 1 87 53)">
              {Array.from({length:10},(_,j)=><rect key={j} x={j*6} y="-4" width="2.5" height="10" rx="1" fill="#004c3c" opacity=".65"/>)}
            </g>
            {!i && <>
              <path d={face} transform="scale(.8)" stroke="white" strokeDasharray="3 5" opacity=".45" fill="none"/>
              <path d="M-77 0H-42L-25 -28L-5 34L17 -41L37 0H77" fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
              <path className="rt-glint" d="M-77 0H-42L-25 -28L-5 34L17 -41L37 0H77" fill="none" stroke="#afffe2" strokeWidth="6" strokeLinecap="round"/>
            </>}
          </g>
          <g transform={`scale(${side} 1)`}>
            <path d="M163 14 L192 29 L220 14" stroke={color} strokeWidth="1.3" strokeDasharray="3 3" fill="none"/>
            <circle cx="163" cy="14" r="4" fill={color} stroke="white"/>
          </g>
        </g>
        <g transform={`translate(${side===1 ? 535 : 3} ${y-5})`}>
          <g className="rt-tag">
            <rect width="112" height="39" rx="10" y="2" fill="#09442e" opacity=".07"/>
            <rect width="112" height="39" rx="10" fill="white" stroke="#cce0d7" />
            <text x="12" y="24" fontFamily="JetBrains, monospace" fontSize="13" fill="#455e58">0{i+1}</text>
            <circle cx="46" cy="19.5" r="8.5" fill={color} />
            <path d={pass ? 'M42 20l3 3 5-6' : 'M43 16.5l6 6m0-6 -6 6'} stroke="white" strokeWidth="1.8" fill="none" strokeLinecap="round"/>
            <text x="61" y="24" fontSize="13" fontWeight="650" fill={color}>{pass ? 'Pass' : 'Fail'}</text>
          </g>
        </g>
      </g>;
    })}
  </svg>;
}

const steps = [
  [Workflow, 'Capture the failure', 'A CI failure report identifies the test file and the exact Git commit that failed.'],
  [Boxes, 'Run it five times', 'Each rerun gets a fresh Node.js and PostgreSQL environment in Docker.'],
  [Fingerprint, 'Read the verdict', 'Compare outcomes, timings and logs. Mixed results indicate a flaky test. Five failures mean a consistent failure. Five passes mean it wasn’t reproduced.'],
];

function Replay() {
  const [choice, choose] = useState(0);
  const [tick, advance] = useState(6);
  const run = examples[choice];
  const passes = run.times.filter(t => t > 0).length;
  const stage = tick === 0 ? 0 : tick < 6 ? 1 : 2;
  const panel = useRef(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        advance(0);
        observer.disconnect();
      }
    }, { threshold: .4 });
    observer.observe(panel.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (tick >= 6) return;
    const id = setTimeout(() => advance(tick+1), tick === 0 ? 950 : 620);
    return () => clearTimeout(id);
  }, [tick, choice]);
  return <section id="how" className="rt-limit rt-section rt-reveal">
    <div className="rt-eyebrow"><span/> How it works</div>
    <h2>From a red build to a verdict.</h2>
    <div className="rt-steps">
      <div className="rt-guides">
        {steps.map(([Icon,heading,body],i) => <button key={heading}
          className={stage === i ? 'rt-focus' : ''} aria-pressed={stage === i}
          onClick={() => advance([0,1,6][i])}>
          <span><Icon size={21}/></span><div><b>{heading}</b><p>{body}</p></div>
        </button>)}
      </div>
      <div className="rt-replay" ref={panel}>
        <div className="rt-replay-top">
          <span className="rt-mono">Recorded runs</span>
          <button onClick={() => advance(0)}><RotateCcw size={14}/>Replay</button>
        </div>
        <div className="rt-picker">
          {examples.map((item,i) => <button key={item.file} aria-pressed={choice === i}
            onClick={() => { choose(i); advance(0); }}>{item.file}</button>)}
        </div>
        <div className="rt-source">
          <a href={run.url} target="_blank" rel="noreferrer"><GitCommitHorizontal size={16}/>{run.sha}<ArrowUpRight size={13}/></a>
          {run.source}
        </div>
        <div className="rt-results">
          {run.times.map((time,i) => <div key={i} className={tick <= i ? '' : time>0 ? 'rt-pass' : 'rt-fail'}>
            <span>Run {i+1}</span>
            <b aria-label={tick <= i ? 'Pending' : time>0 ? 'Passed' : 'Failed'}>
              {tick <= i ? <Timer size={18}/> : time > 0 ? <Check size={20}/> : <X size={20}/>}
            </b>
            <span>{tick <= i ? '—' : Math.abs(time)+' ms'}</span>
          </div>)}
        </div>
        <div className="rt-decision" aria-live="polite">
          {stage === 2 ? <><b>{run.verdict} · {passes}/5 passed</b><p>{run.note}</p></> :
          <><b>{stage === 0 ? 'Reading the failure report…' : 'Replaying five attempts…'}</b>
            <p>Recorded timings from Sample_Repo. Replay speed is adjusted for this demo.</p></>}
        </div>
      </div>
    </div>
  </section>;
}

const questions = [
  ['What makes a test flaky?', 'A flaky test passes and fails on the same code. ReproTrace looks for that pattern in five reruns. A consistent result in five attempts cannot rule out every intermittent failure.'],
  ['Which repositories can I connect?', 'You can connect public GitHub repositories you own. The local runner supports .test.js files that use Node’s built-in test runner and provides a PostgreSQL database.'],
  ['Will I lose my builds if I sign out?', 'Your live build history is stored in MongoDB under your connected repositories. Sign back in with the same GitHub account to see it. Disconnecting a repository deletes its saved builds.'],
  ['Does ReproTrace change my code?', 'The live workflow ends at classification. Sample Data lets you preview root cause analysis, suggested patches and simulated validation. These examples make no repository changes.'],
];

export function Landing() {
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      for (const item of entries) if (item.isIntersecting) {
        item.target.classList.add('rt-visible');
        observer.unobserve(item.target);
      }
    }, { rootMargin:'0px 0px -5% 0px' });
    document.querySelectorAll('.rt-reveal').forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  return <div className="rt-public">
    <MarketingHeader />
    <div role="main">
      <section className="rt-hero">
        <div className="rt-limit rt-split">
          <div className="rt-intro">
            <div className="rt-eyebrow"><span/> CI test reproduction</div>
            <h1>Flaky test or a<br/><em>real failure?</em></h1>
            <p>ReproTrace reruns a failed test five times in isolated Docker containers. See which failures repeat and which come and go.</p>
            <div className="rt-actions">
              <a className="rt-button" href="/login">Get started <ArrowRight size={18}/></a>
              <a className="rt-button rt-ghost" href="#how"><CirclePlay size={18}/> See how it works</a>
            </div>
          </div>
          <div className="rt-figure"><TestStack/></div>
        </div>
      </section>
      <section id="problem" className="rt-issue">
        <div className="rt-limit rt-reveal">
          <div className="rt-stat"><div className="rt-matrix" aria-hidden="true">
            {Array.from({length:100},(_,i)=><i key={i} style={{'--n': i}}/>)}
          </div><strong>84<em>%</em></strong></div>
          <div className="rt-explain">
            <div className="rt-eyebrow"><span/> The problem</div>
            <h2>One failure tells you very little.</h2>
            <p>Google reported in 2016 that flaky tests were involved in about 84% of the changes from passing to failing in its post-submit CI system.</p>
            <p>A retry that passes can hide a real bug. Repeated runs on the same commit give you more evidence before you change the code.</p>
            <a href="https://testing.googleblog.com/2016/05/?hl=id" target="_blank" rel="noreferrer">Google Testing Blog · May 2016 <ArrowUpRight size={15}/></a>
          </div>
        </div>
      </section>
      <Replay />
      <section id="faq" className="rt-faq">
        <div className="rt-limit rt-reveal">
          <div><div className="rt-eyebrow"><span/> FAQ</div><h2>Common questions</h2></div>
          <div>{questions.map(([question,answer]) => <details key={question}>
            <summary>{question}<Plus size={20}/></summary><p>{answer}</p>
          </details>)}</div>
        </div>
      </section>
    </div>
    <div className="rt-limit rt-foot"><Brand/><a href="/login" className="rt-button rt-small">Try now <ArrowUpRight size={16}/></a></div>
  </div>;
}

export function Login() {
  const error = new URLSearchParams(location.search).get('error');
  return <div className="rt-public rt-login">
    <div className="rt-limit rt-top"><Brand/><a className="rt-back" href="/"><ArrowLeft size={16}/> Back to home</a></div>
    <div className="rt-login-body" role="main">
      <div className="rt-login-box">
        <span className="rt-mark"><Activity size={32} strokeWidth={2.5}/></span>
        <h1>Sign in to ReproTrace</h1>
        <p>Connect your GitHub account to see your repositories and saved build history.</p>
        {error && <p role="alert">{error === 'cancelled' ? 'Sign-in was cancelled.' : 'GitHub sign-in could not finish. Please try again.'}</p>}
        <a className="rt-button" href="/auth/github">
          <svg viewBox="0 0 16 16" width="20" height="20" fill="currentColor" aria-hidden="true">
            <path d="M8 0C3.58 0 0 3.58 0 8a8 8 0 0 0 5.47 7.59c.4.07.55-.17.55-.39v-1.49c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.71 1.22 1.87.87 2.33.67.07-.52.28-.87.51-1.07-1.78-.2-3.65-.89-3.65-3.95 0-.87.31-1.59.82-2.15-.08-.2-.35-1.02.08-2.12 0 0 .67-.21 2.2.82A7.6 7.6 0 0 1 8 3.74c.68 0 1.36.09 2 .27 1.53-1.03 2.2-.82 2.2-.82.43 1.1.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.31c0 .22.15.46.55.39A8 8 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/>
          </svg>
          Log in with GitHub
        </a>
        <a className="rt-demo" href="/dashboard?demo=1">Explore sample data <ArrowRight size={15}/></a>
        <small><LockKeyhole size={14}/> Only public repositories you own can be connected.</small>
      </div>
    </div>
  </div>;
}
