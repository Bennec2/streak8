import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
const app=fs.readFileSync(new URL('../App.tsx',import.meta.url),'utf8');
const board=fs.readFileSync(new URL('../components/CampaignLeaderboard.tsx',import.meta.url),'utf8');
const index=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
test('paid only, no trophy non-paid',()=>{assert.match(board,/paid members only/);assert.match(app,/aria-label="Leaderboard"/);assert.match(board,/if \(!member\) return null/);});
test('final board tabs grouped default monthly everyone',()=>{for(const x of ['Everyone','Friends','All-time','Monthly','Weekly','CAMPAIGN GAME','⭐ (YOU)','best this month'])assert.ok(board.includes(x)||app.includes(x),x);assert.match(board,/useState<'everyone' \| 'friends'>\('everyone'\)/);assert.match(board,/useState<'all' \| 'monthly' \| 'weekly'>\('monthly'\)/);});
test('streak8 endpoint period scope, no My Progress link, finish posts preserved',()=>{assert.match(board,/game=streak8&period=/);assert.ok(!app.includes('my-progress'));assert.match(app,/ns\.finish\(\{ score: streak/);});
test('empty states',()=>{assert.match(board,/No scores yet/);assert.match(board,/Add friends/);assert.match(board,/You lead/);});

test('nav trophy opens board, no toast, strip one line',()=>{assert.match(index,/leaderboard:function\(\)\{var b=document\.querySelector\('button\[aria-label="Full leaderboard"\]'\)/);assert.ok(!index.includes('leaderboard:null'));assert.match(board,/flexWrap: 'nowrap'/);assert.match(board,/Finish a game to join'/);assert.match(app,/MutationObserver/);});

test('finish no auto mini board or Full leaderboard link, board only via trophy/Board',()=>{assert.ok(!app.includes('board.top.map'));assert.ok(!app.includes('🏆 Full leaderboard'));assert.ok(!board.includes('<Rows rows={(data?.top'));assert.match(app,/Score posted/);assert.match(board,/🏆 Board/);});

test('prod top nav present and visible',()=>{assert.match(index,/window\.NTHNav=\{slug:'streak8',title:'Streak8',mode:'fixed'/);assert.match(index,/nthstar-nav\.js/);assert.match(index,/\.nthnav-bar\.nthnav-fixed\{display:flex !important;visibility:visible !important/);assert.match(index,/margin-top:56px/);});

test('strip full width prod layout',()=>{assert.match(board,/width: 'calc\(100% - 24px\)'/);assert.match(board,/alignSelf: 'stretch'/);});
