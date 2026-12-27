// Geometry only: never infer legal access from geometry alone.
export function gateTurn(roadBefore,roadAfter,gate){
 const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
 if(![roadBefore,roadAfter,gate].every(valid))return 'unknown';
 const lat=(roadBefore[0]+roadAfter[0])/2, s=111000*Math.cos(lat*Math.PI/180);
 const x=(roadAfter[1]-roadBefore[1])*s,y=(roadAfter[0]-roadBefore[0])*111000;
 const gx=(gate[1]-roadBefore[1])*s,gy=(gate[0]-roadBefore[0])*111000;
 const len=Math.hypot(x,y);if(len<5)return 'unknown';
 const along=(gx*x+gy*y)/len, side=(x*gy-y*gx)/len;
 if(along<0||along>len||Math.abs(side)<3||Math.abs(side)>30)return 'unknown';
 return side>0?'left':'right';
}
export function validateGate(inbound,outbound,gate){
 if(!Array.isArray(inbound)||inbound.length!==2||!Array.isArray(outbound)||outbound.length!==2)return false;
 return gateTurn(...inbound,gate)==='left'&&gateTurn(...outbound,gate)==='left';
}

// Rank only candidates with independently verified legal access.
export function selectGateRoute(candidates,gate,metric='duration'){
 if(!Array.isArray(candidates)||!['duration','distance'].includes(metric))return null;
 let best=null;
 for(const c of candidates){
  if(!c||c.accessVerified!==true||!Number.isFinite(c[metric])||c[metric]<0)continue;
  if(!validateGate(c.inbound,c.outbound,gate))continue;
  if(best===null||c[metric]<best[metric])best=c;
 }
 return best;
}
