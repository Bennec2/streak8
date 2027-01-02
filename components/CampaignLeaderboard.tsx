import React, { useCallback, useEffect, useState } from 'react';

// Campaign leaderboard (Earl final, 2027-01-02): paid members only.
// Non-paid: no trophy, no board, no rank strip (gold Membership in nav).
// Score = finished streak 0-8, higher better, best monthly-season counts. Posts on finish via existing NTHScores.
export interface RankRow { username?: string; displayName?: string; bestScore: number; rank: number; isMe?: boolean }
export interface RankData { season?: { label: string; caption: string }; signedIn?: boolean; top?: RankRow[]; me?: RankRow | null; above?: RankRow | null; gapAbove?: number | null; totalPlayers?: number }
const money = (n: number) => String(Math.round(n)); // streak score
export async function fetchSession(): Promise<{ signedIn: boolean; isMember: boolean }> {
  try { const r = await fetch('https://nthstargames.com/api/auth/session', { credentials: 'include' }); const j = await r.json(); return { signedIn: !!j.signedIn, isMember: !!j.isMember }; }
  catch { return { signedIn: false, isMember: false }; }
}
export async function fetchRank(period = 'monthly', scope = 'everyone'): Promise<RankData> {
  const r = await fetch(`https://nthstargames.com/api/campaign/rank?game=streak8&period=${period}&scope=${scope}`, { credentials: 'include' });
  if (!r.ok) throw new Error('rank ' + r.status); return r.json();
}
export function useCampaign(refreshKey: number) {
  const [member, setMember] = useState<boolean | null>(null);
  const [data, setData] = useState<RankData | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    const s = await fetchSession(); setMember(s.isMember);
    // Trophy removed for non-paid
    if (!s.isMember) document.querySelectorAll('button[aria-label="Leaderboard"]').forEach(b => { (b as HTMLElement).style.display = 'none'; });
    if (!s.isMember) return;
    try { setData(await fetchRank()); setError(false); } catch { setError(true); }
  }, []);
  useEffect(() => { load(); }, [load, refreshKey]);
  return { member, data, error, retry: load };
}
const Badge = () => <span style={{ background: '#f5c542', borderRadius: 999, padding: '3px 7px', fontSize: 10, whiteSpace: 'nowrap', fontWeight: 800 }}>★ CAMPAIGN GAME</span>;
export function CampaignStrip({ member, data, onOpen }: { member: boolean | null; data: RankData | null; onOpen: () => void }) {
  if (!member) return null;
  const me = data?.me, above = data?.above;
  return <div style={{ background: '#241d16', color: '#fff', borderRadius: 14, padding: '10px 14px', margin: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'nowrap' }}>
    <span style={{ fontSize: 12, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><Badge /> <b>{me ? `#${me.rank} · ${data?.season?.label ?? ''} season` : 'Finish a game to join'}</b>
      {me && <><br /><small>{above ? `${money(data?.gapAbove ?? 0)} behind ${above.username ?? above.displayName ?? 'next player'} · ` : 'You lead · '}your best this month {money(me.bestScore)} (not current streak)</small></>}</span>
    <button onClick={onOpen} aria-label="Full leaderboard" style={{ background: 'none', border: 0, color: '#f5c542', fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}>🏆 Board</button>
  </div>;
}
export function CampaignFinish({ member, data, score, prevRank, onPlayAgain, onOpen, error, retry }: any) {
  if (!member) return null;
  const me = data?.me, above = data?.above;
  const moved = prevRank && me ? prevRank - me.rank : 0;
  const bestStands = me && score < me.bestScore;
  return <div style={{ background: '#fff8ec', borderRadius: 18, padding: 16, margin: '12px auto', maxWidth: 448, width: '100%' }}>
    <Badge />
    {error ? <><p style={{ fontWeight: 700 }}>Posting failed — your score is kept.</p>
      <button onClick={retry} style={{ width: '100%', padding: 12, border: 0, borderRadius: 12, background: '#241d16', color: '#fff', fontWeight: 800 }}>Retry posting</button></>
    : <><p style={{ margin: '10px 0' }}>Streak <b>{money(score)}</b> posted{me ? <> · <b>#{me.rank}</b>{moved > 0 ? ` ▲${moved}` : moved < 0 ? ` ▼${-moved}` : ''}</> : ''}<br />
      <small>{bestStands ? `Best this month stands: ${money(me.bestScore)}` : above ? `Next target: beat ${above.username ?? above.displayName}'s ${money(above.bestScore)}` : me ? 'You lead the board' : 'Finish a game to join'}</small></p>
      <Rows rows={(data?.top ?? []).slice(0, 5)} me={me} />
      <button onClick={onPlayAgain} style={{ width: '100%', padding: 13, border: 0, borderRadius: 12, background: '#2e7d32', color: '#fff', fontWeight: 800, marginTop: 10 }}>▶ Play again</button>
      <button onClick={onOpen} style={{ width: '100%', padding: 12, border: 0, borderRadius: 12, background: '#efe9df', fontWeight: 800, marginTop: 8 }}>🏆 Full leaderboard</button></>}
  </div>;
}
function Rows({ rows, me }: { rows: RankRow[]; me?: RankRow | null }) {
  if (!rows.length) return <p style={{ fontSize: 13 }}>No scores yet — finish a game and you'll be #1.</p>;
  return <div style={{ background: '#fff', borderRadius: 14, padding: '2px 12px' }}>{rows.map((r, i) =>
    <div key={i} style={{ display: 'grid', gridTemplateColumns: '30px 1fr 100px', padding: '10px 0', borderTop: i ? '1px solid #eee' : 0, background: me && r.rank === me.rank && r.bestScore === me.bestScore ? 'linear-gradient(90deg,#f5c542,#ffe08a)' : undefined, border: me && r.rank === me.rank && r.bestScore === me.bestScore ? '3px solid #b96b23' : undefined, borderRadius: 12, fontWeight: me && r.rank === me.rank && r.bestScore === me.bestScore ? 900 : undefined, fontSize: me && r.rank === me.rank && r.bestScore === me.bestScore ? 16 : undefined, paddingLeft: 8, paddingRight: 8, margin: '4px -4px' }}>
      <span>{r.rank}</span><span>{r.username ?? r.displayName ?? 'Member'}{me && r.rank === me.rank && r.bestScore === me.bestScore ? ' ⭐ (YOU)' : ''}</span>
      <b style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{money(r.bestScore)}</b></div>)}</div>;
}
export function CampaignBoardModal({ member, data, onClose }: any) {
  const [who, setWho] = useState<'everyone' | 'friends'>('everyone');
  const [when, setWhen] = useState<'all' | 'monthly' | 'weekly'>('monthly');
  const [board, setBoard] = useState<RankData | null>(data);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!member) return;
    setLoading(true);
    fetchRank(when, who).then(setBoard).catch(() => setBoard(null)).finally(() => setLoading(false));
  }, [member, who, when]);
  if (!member) return null;
  const tab = (active: boolean) => ({ padding: '8px 2px', border: 0, borderRadius: 10, background: active ? '#fff' : 'transparent', fontWeight: 800, fontSize: 11, cursor: 'pointer' } as React.CSSProperties);
  return <div role="dialog" aria-label="Leaderboard" style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: 'rgba(28,20,12,.55)' }}>
    <div style={{ background: '#fff8ec', borderRadius: 22, padding: 16, maxWidth: 460, width: '100%', maxHeight: '88dvh', overflow: 'auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <b style={{ fontSize: 20, color: '#3b2a8f' }}>🏆 Leaderboard</b><Badge />
        <button onClick={onClose} aria-label="Close" style={{ width: 34, height: 34, borderRadius: '50%', border: 0, background: '#efe9df', fontWeight: 800 }}>✕</button></div>
      <p style={{ fontSize: 13, color: '#6b5d4f' }}>Streak8 only · {board?.season?.caption ?? 'best streak this month (not current)'}</p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 6px 1fr 1fr 1fr', gap: 4, background: '#efe6d8', borderRadius: 14, padding: 5, textAlign: 'center' }}>
        <button style={tab(who === 'everyone')} onClick={() => setWho('everyone')}>👥<br />Everyone</button>
        <button style={tab(who === 'friends')} onClick={() => setWho('friends')}>🤝<br />Friends</button>
        <span style={{ background: '#d8c9ae', borderRadius: 3 }} />
        <button style={tab(when === 'all')} onClick={() => setWhen('all')}>♾️<br />All-time</button>
        <button style={tab(when === 'monthly')} onClick={() => setWhen('monthly')}>📅<br />Monthly</button>
        <button style={tab(when === 'weekly')} onClick={() => setWhen('weekly')}>🗓️<br />Weekly</button></div>
      <div style={{ marginTop: 12 }}>
        {loading ? <p style={{ fontSize: 14 }}>Loading…</p>
        : who === 'friends' && !(board?.top?.length) ? <><Rows rows={[]} me={board?.me} /><p style={{ fontSize: 13 }}><a href="https://nthstargames.com/friends">Add friends</a></p></>
        : <Rows rows={board?.top ?? []} me={board?.me} />}</div>
    </div></div>;
}
