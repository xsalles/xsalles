import { mkdir, writeFile, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
const token=process.env.GITHUB_TOKEN;
const login=process.env.PROFILE_LOGIN || 'xsalles';
if(!token) throw new Error('GITHUB_TOKEN is required');
async function gql(query,variables){
 for(let n=0;n<3;n++){
  const response=await fetch('https://api.github.com/graphql',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','User-Agent':'salles-profile'},body:JSON.stringify({query,variables}),signal:AbortSignal.timeout(20000)});
  if([429,502,503,504].includes(response.status)&&n<2){await new Promise(r=>setTimeout(r,1000*2**n));continue;}
  if(!response.ok)throw new Error('GitHub GraphQL HTTP '+response.status);
  const data=await response.json();if(data.errors?.length||!data.data)throw new Error('GitHub returned incomplete GraphQL data');return data.data;
 }
 throw new Error('GitHub unavailable');
}
const end=new Date();const start=new Date(end);start.setUTCFullYear(start.getUTCFullYear()-1);start.setUTCDate(start.getUTCDate()+1);start.setUTCHours(0,0,0,0);
const data=await gql(`query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){totalCommitContributions totalPullRequestContributions contributionCalendar{totalContributions weeks{contributionDays{date contributionCount contributionLevel}}}} repositories(privacy:PUBLIC,ownerAffiliations:OWNER,first:100){totalCount pageInfo{hasNextPage endCursor} nodes{primaryLanguage{name}}}}}`,{login,from:start.toISOString(),to:end.toISOString()});
const u=data.user; if(!u)throw new Error('GitHub user not found');
const c=u.contributionsCollection,cal=c.contributionCalendar;
if(!Number.isInteger(cal.totalContributions)||!Array.isArray(cal.weeks)||cal.weeks.length<50||cal.weeks.length>54||!Number.isInteger(c.totalPullRequestContributions)||!Number.isInteger(c.totalCommitContributions)||!Number.isInteger(u.repositories.totalCount))throw new Error('Unexpected contribution data');
let repos=u.repositories,nodes=[...repos.nodes],cursor=repos.pageInfo.endCursor;
while(repos.pageInfo.hasNextPage){const next=await gql(`query($login:String!,$cursor:String!){user(login:$login){repositories(privacy:PUBLIC,ownerAffiliations:OWNER,first:100,after:$cursor){pageInfo{hasNextPage endCursor} nodes{primaryLanguage{name}}}}}`,{login,cursor});repos=next.user.repositories; if(repos.pageInfo.hasNextPage&&cursor===repos.pageInfo.endCursor)throw new Error('Repeated pagination cursor');cursor=repos.pageInfo.endCursor;nodes.push(...repos.nodes);}
if(nodes.length!==u.repositories.totalCount)throw new Error('Incomplete public repository pagination');
const lang=new Map();for(const r of nodes){if(r?.primaryLanguage?.name){const name=r.primaryLanguage.name;lang.set(name,(lang.get(name)||0)+1);}}
const ranked=[...lang].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,5);
const levels=['NONE','FIRST_QUARTILE','SECOND_QUARTILE','THIRD_QUARTILE','FOURTH_QUARTILE'];
const days=cal.weeks.flatMap(w=>w.contributionDays);
if(days.length<350||days.length>366||new Set(days.map(d=>d.date)).size!==days.length||days.some(d=>!Number.isInteger(d.contributionCount)||d.contributionCount<0))throw new Error('Incomplete or invalid calendar');
if(days.reduce((sum,d)=>sum+d.contributionCount,0)!==cal.totalContributions)throw new Error('Calendar total does not match daily counts');
const dates=days.map(d=>d.date);if(dates.some(d=>!/^\d{4}-\d{2}-\d{2}$/.test(d)))throw new Error('Invalid contribution dates');
const esc=v=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const svg=(h,title,b)=>'<svg xmlns="http://www.w3.org/2000/svg" width="760" height="'+h+'" viewBox="0 0 760 '+h+'" role="img" aria-label="'+esc(title)+'"><title>'+esc(title)+'</title>'+b+'</svg>';
const txt=(x,y,v,size,weight,color,extra='')=>'<text x="'+x+'" y="'+y+'" font-family="Inter,Arial,sans-serif" font-size="'+size+'" font-weight="'+weight+'" fill="'+color+'" '+extra+'>'+esc(v)+'</text>';
const rect=(x,y,w,h,f,s='none')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+f+'" stroke="'+s+'"/>';
const fmt=v=>v.toLocaleString('pt-BR');
const output=new Map();
for(const theme of ['dark','light']){
 const dark=theme==='dark',bg=dark?'#080808':'#ffffff',fg=dark?'#ffffff':'#080808',muted=dark?'#b8b8b8':'#505050',rule=dark?'#343434':'#d4d4d4';
 const colors=dark?['#242424','#555555','#888888','#bbbbbb','#ffffff']:['#eeeeee','#bdbdbd','#858585','#484848','#111111'];
 let cells='';cal.weeks.forEach((w,i)=>w.contributionDays.forEach(d=>{const k=levels.indexOf(d.contributionLevel);if(k<0||!Number.isInteger(d.contributionCount)||d.contributionCount<0)throw new Error('Invalid contribution day');const row=new Date(d.date+'T00:00:00Z').getUTCDay();cells+='<rect x="'+(22+i*13.25)+'" y="'+(88+row*15)+'" width="11" height="12" rx="1" fill="'+colors[k]+'"><title>'+esc(d.date+': '+d.contributionCount+' contribuições')+'</title></rect>';}));
 const intro=rect(0,0,760,235,bg,rule)+txt(22,30,'ALWAYS BUILDING',13,800,muted,'letter-spacing="1.8"')+txt(22,65,fmt(cal.totalContributions)+' contribuições',28,850,fg)+txt(738,30,dates[0]+' / '+dates.at(-1),11,600,muted,'text-anchor="end"');
 const footer=txt(22,217,'Atividade registrada no calendário do GitHub',12,500,muted)+txt(738,217,'MENOS  →  MAIS',11,700,muted,'text-anchor="end"');
 const motion='<style>@media(prefers-reduced-motion:no-preference){.scan{animation:scan 4.5s linear 1 forwards}@keyframes scan{0%{transform:translateX(-50px);opacity:0}15%{opacity:.22}85%{opacity:.22}100%{transform:translateX(740px);opacity:0}}}</style><rect class="scan" x="0" y="86" width="38" height="107" fill="'+fg+'" opacity="0" pointer-events="none"/>';
 output.set('assets/contributions/static-'+theme+'.svg',svg(235,'Calendário real de contribuições: '+fmt(cal.totalContributions),intro+cells+footer));
 output.set('assets/contributions/activity-'+theme+'.svg',svg(235,'Calendário real de contribuições: '+fmt(cal.totalContributions),intro+cells+motion+footer));
 let analytics=rect(0,0,760,315,bg,rule)+txt(22,30,'GITHUB / DEVELOPMENT ACTIVITY',13,800,muted,'letter-spacing="1.5"');
 const metrics=[[cal.totalContributions,'CONTRIBUIÇÕES'],[c.totalCommitContributions,'CONTRIB. DE COMMIT'],[c.totalPullRequestContributions,'CONTRIB. DE PR'],[u.repositories.totalCount,'REPOS PÚBLICOS']];
 metrics.forEach(([v,name],i)=>{const x=22+(i%2)*360,y=55+Math.floor(i/2)*85;analytics+=rect(x,y,338,70,bg,rule)+txt(x+10,y+38,fmt(v),34,900,fg,'font-style="italic"')+txt(x+10,y+58,name,11,700,muted);});
 analytics+=txt(22,243,'LINGUAGEM PRINCIPAL · NÚMERO DE REPOSITÓRIOS PÚBLICOS',11,750,muted);
 ranked.forEach(([name,count],i)=>{const x=22+i*143;analytics+=txt(x,271,name.slice(0,18),13,700,fg)+txt(x,290,String(count),12,500,muted);});
 analytics+=txt(22,308,'Contribuições, commits e PRs: período do calendário. Repositórios: total atual.',10,500,muted);
 output.set('assets/analytics/analytics-'+theme+'.svg',svg(315,'Métricas reais do GitHub: '+metrics.map(([v,n])=>n+' '+v).join('; '),analytics));
}
// All requests and validation finish before writing. CI only commits on success.
for(const [path,contents] of output){await mkdir(dirname(path),{recursive:true});await writeFile(path+'.tmp',contents,'utf8');}
for(const path of output.keys())await rename(path+'.tmp',path);
console.log('Generated '+output.size+' SVG assets from GitHub GraphQL.');
