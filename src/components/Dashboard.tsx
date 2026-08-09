import { useState } from 'react';
import { ArrowRight, Crown, Search } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface ToolCardData { id: string; name: string; icon: LucideIcon; desc: string; section: string; }
const featuredIds = new Set(['docx2pdf', 'merge', 'ocr', 'compress']);
const labels: Record<string, string> = { docx2pdf: 'Most used', merge: 'Essential', ocr: 'AI-Powered', compress: 'Save space' };

export default function Dashboard({ tools, onSelect, onUpgrade, proRemaining, proLimit, isPro, isTrial, trialEndsAt, isTokenUser, tokenBalance }: {
  tools: ToolCardData[]; onSelect: (id: string) => void; onUpgrade: () => void;
  proRemaining: number; proLimit: number; isPro: boolean; isTrial: boolean; trialEndsAt: string | null;
  isTokenUser: boolean; tokenBalance: number;
}) {
  const [q, setQ] = useState('');
  const filter = (arr: ToolCardData[]) => arr.filter(t => t.name.toLowerCase().includes(q.toLowerCase()) || t.desc.toLowerCase().includes(q.toLowerCase()));
  const featured = filter(tools.filter(t => featuredIds.has(t.id)));
  const free = filter(tools.filter(t => t.section === 'Free' && !featuredIds.has(t.id)));
  const pro = filter(tools.filter(t => t.section === 'Pro' && !featuredIds.has(t.id)));

  return (
    <div className='dashboard'>
      <section className='hero'>
        <h1>Format<span>Toolkit</span></h1>
        <p>The private document converter. Everything runs locally in your browser.</p>
        <div className='hero-search'>
          <div className='search-wrap'>
            <Search size={16} />
            <input className='search-input' type='text' placeholder='Search tools...' value={q} onChange={e => setQ(e.target.value)} />
          </div>
        </div>
        <div className='hero-stats'>
          <div className='stat'><span className='stat-value'>{tools.length}</span><span className='stat-label'>Tools</span></div>
          <div className='stat'><span className='stat-value'>0</span><span className='stat-label'>Uploads</span></div>
          <div className='stat'><span className='stat-value'>100%</span><span className='stat-label'>Private</span></div>
        </div>
      </section>

      {q && (
        <section className='tools-section'>
          <div className='section-header'><h2>Results for "{q}"</h2></div>
          <div className='tool-grid'>
            {featured.map(t => <Card key={t.id} {...t} onClick={() => onSelect(t.id)} />)}
            {free.map(t => <Card key={t.id} {...t} onClick={() => onSelect(t.id)} />)}
            {pro.map(t => <Card key={t.id} {...t} onClick={() => onSelect(t.id)} pro />)}
          </div>
        </section>
      )}

      {!q && (
        <>
          <section className='tools-section'>
            <div className='section-header'><h2>Featured</h2><span className='section-badge'>Start here</span></div>
            <div className='featured-grid'>
              {featured.map(t => (
                <button key={t.id} type='button' className='featured-card' onClick={() => onSelect(t.id)}>
                  <span className='fc-icon'><t.icon size={19} /></span>
                  <div className='fc-body'><h3>{t.name}</h3><p>{t.desc}</p></div>
                  {t.section === 'Pro' ? <span className='fc-label'>PRO</span> : <span className='fc-label'>{labels[t.id] || 'Popular'}</span>}
                </button>
              ))}
            </div>
          </section>

          <section className='tools-section'>
            <div className='section-header'><h2>Free Tools</h2><span className='section-badge'>Always free</span></div>
            <div className='tool-grid'>{free.map(t => <Card key={t.id} {...t} onClick={() => onSelect(t.id)} />)}</div>
          </section>

          <section className='tools-section'>
            <div className='section-header'><h2>Pro Tools</h2><span className='section-badge'>{isPro || isTrial ? 'Unlimited' : isTokenUser ? `${tokenBalance} conversions left` : `${proRemaining}/${proLimit} trials today`}</span></div>
            <button type='button' className='plan-banner' onClick={onUpgrade}>
              <span className='plan-banner-icon'><Crown size={18} /></span>
              <span className='plan-banner-copy'>
                <strong>{isPro ? 'Pro is active on this device' : isTrial ? 'Full Pro trial active' : isTokenUser ? (tokenBalance > 0 ? `${tokenBalance} Pro conversions left` : 'Your token pack is used up') : 'Go Pro and stop counting conversions'}</strong>
                <small>
                  {isPro
                    ? 'Unlimited conversions, 200 MB files, batch mode.'
                    : isTrial
                      ? 'Unlimited access until ' + (trialEndsAt ? new Date(trialEndsAt).toLocaleDateString() : 'soon') + '.'
                      : isTokenUser
                        ? (tokenBalance > 0 ? 'Use your remaining conversions, then renew anytime.' : 'Buy another token pack or switch to Pro for unlimited access.')
                        : 'Unlimited conversions, 200 MB files, batch mode and all OCR languages.'}
                </small>
              </span>
              <span className='plan-banner-cta'>View plans <ArrowRight size={14} /></span>
            </button>
            <div className='tool-grid'>{pro.map(t => <Card key={t.id} {...t} onClick={() => onSelect(t.id)} pro />)}</div>
          </section>
        </>
      )}

      <footer className='dash-footer'>
        <p>Your files stay on your device. No server ever sees them.</p>
      </footer>
    </div>
  );
}

function Card({ name, icon: Icon, desc, pro, onClick }: ToolCardData & { pro?: boolean; onClick: () => void }) {
  return (
    <button type='button' className='tool-card' onClick={onClick}>
      <div className='tc-top'>
        <span className='tc-icon'><Icon size={17} /></span>
        {pro && <span className='tc-badge'>PRO</span>}
      </div>
      <div className='tc-body'><h4>{name}</h4><p>{desc}</p></div>
    </button>
  );
}
