import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
const app=fs.readFileSync(new URL('../App.tsx',import.meta.url),'utf8');
const board=fs.readFileSync(new URL('../components/CampaignLeaderboard.tsx',import.meta.url),'utf8');
const index=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
test('paid only, no trophy non-paid',()=>{assert.match(board,/paid members only/);assert.match(app,/aria-label="Leaderboard"/);assert.match(board,/if \(!member\) return null/);});
test('final board tabs grouped default monthly everyone',()=>{for(const x of ['Everyone','Friends','All-time','Monthly','Weekly','CAMPAIGN GAME','⭐ (YOU)','best streak this month'])assert.ok(board.includes(x)||app.includes(x),x);assert.match(board,/useState<'everyone' \| 'friends'>\('everyone'\)/);assert.match(board,/useState<'all' \| 'monthly' \| 'weekly'>\('monthly'\)/);});
test('streak8 endpoint period scope, no My Progress link, finish posts preserved',()=>{assert.match(board,/game=streak8&period=/);assert.ok(!app.includes('my-progress'));assert.match(app,/ns\.finish\(\{ score: streak/);});
test('empty states',()=>{assert.match(board,/No scores yet/);assert.match(board,/Add friends/);assert.match(board,/You lead/);});

test('nav trophy opens board via event, no toast, no campaign strip',()=>{assert.match(index,/nthstar:open-leaderboard/);assert.ok(!index.includes('leaderboard:null'));assert.ok(!app.includes('CampaignStrip'));assert.ok(!board.includes('CampaignStrip'));assert.ok(!board.includes('🏆 Board'));assert.match(app,/addEventListener\('nthstar:open-leaderboard'/);assert.match(app,/MutationObserver/);});

test('finish no auto mini board, board only via trophy',()=>{assert.ok(!app.includes('board.top.map'));assert.ok(!app.includes('🏆 Full leaderboard'));assert.ok(!board.includes('<Rows rows={(data?.top'));assert.match(app,/Score posted/);});

test('prod top nav present and visible',()=>{assert.match(index,/window\.NTHNav=\{slug:'streak8',title:'',mode:'fixed'/);assert.match(index,/nthstar-nav\.js/);assert.match(index,/\.nthnav-bar\.nthnav-fixed\{display:flex !important;visibility:visible !important/);assert.match(index,/margin-top:56px/);});

test('nav board width, no strip',()=>{assert.match(index,/width:min\(768px/);assert.ok(!board.includes('CampaignStrip'));});
test('trophy sole entry, early tap not lost, modal paid only',()=>{assert.match(app,/Register before session resolves/);assert.match(board,/export function CampaignBoardModal[\s\S]*?if \(!member\) return null/);assert.ok(!app.includes('CampaignStrip'));});

test('help in nav menu only, logo-only nav, bottom controls accessible',()=>{assert.match(index,/title:''/);assert.match(index,/howToPlay:function/);assert.match(app,/title="Help"/);assert.match(app,/className="hidden" aria-hidden/);assert.ok(!app.includes('HelpCircle className="w-6 h-6" />\n            </button>\n        </div>\n      </header>')||app.includes('hidden'));assert.match(app,/z-40 shrink-0 w-full pointer-events-auto/);assert.match(app,/safe-area-inset-bottom/);assert.match(app,/h-\[100dvh\]/);assert.match(index,/bottom:calc\(118px/);});
