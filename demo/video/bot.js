/* Capture bot: plays a match with the moves a player has (plant, collect dew, Super Bloom) and nothing else.
 * seedSave(BB, n, upgrades) marks campaign stages 1..n as cleared; makeBot(BB, game) thinks every 15 steps, so a seed always replays the same. */
(function(){var root=typeof window!=='undefined'?window:global;
root.seedSave=function(BB,n,tiers){for(var i=1;i<=n;i++)BB.Meta.applyReport({runId:'s'+i,mode:'campaign',stageId:'c'+i,level:i,won:true,time:90,wavesSurvived:5,sweepersUsed:0,sproutsLost:0,bossKills:{}});
 (tiers||[]).forEach(function(id){BB.Save.data.coins=9999;BB.Meta.buyUpgrade(id);});};
root.makeBot=function(BB,g,opt){opt=opt||{};var C=BB.CFG,n=0,orig=g.update;
 function put(r,c,k){return g.canPlace(r,c,k).ok&&g.tryPlace(r,c,k);}
 function live(e){return !e.dead&&e.state!=='DYING';}
 function has(k){return g.rules.cardOrder.indexOf(k)>=0;}
 function think(){
  g.pickups.slice().forEach(function(q){if(!q.dead&&(q.state==='RESTING'||(q.state==='FALLING'&&q.y>200)))g.tryCollectAt(q.x,q.y);});
  var es=g.enemies.filter(live),r,t=g.time,R=C.LAWN_X+C.COLS*C.TILE_W;
  if(has('emberGourd')){var best=null;es.forEach(function(e){if(e.x>R-60)return;var c=Math.floor((e.x-22-C.LAWN_X)/C.TILE_W);[e.row-1,e.row,e.row+1].forEach(function(rr){if(rr<0||rr>4||c<0||c>8||!g.canPlace(rr,c,'emberGourd').ok)return;var x=C.LAWN_X+(c+.5)*C.TILE_W;var k=es.filter(function(o){return Math.abs(o.row-rr)<=1&&Math.abs(o.x-18-x)<130;}).length;if(!best||k>best.k)best={k:k,r:rr,c:c};});});
   if(best&&best.k>=(opt.crowd||3))put(best.r,best.c,'emberGourd');}
  if(g.superReady()){var br=-1,bk=1;for(r=0;r<5;r++){var s=g.grid[r][2]||g.grid[r][3];if(!s)continue;var k=es.filter(function(e){return e.row===r&&e.x<R;}).length;if(k>bk){bk=k;br=r;}}if(br>=0)g.trySuper(br,g.grid[br][2]?2:3);}
  var threat=[0,1,2,3,4].map(function(r){return es.filter(function(e){return e.row===r;}).length;});
  var order=[2,1,3,0,4];
  var dews=0;for(r=0;r<5;r++){if(g.grid[r][0])dews++;}
  for(r of order)if(threat[r]&&!g.grid[r][2]&&put(r,2,'pipPod'))return;
  if(dews<5){for(r of order)if(!g.grid[r][0]&&put(r,0,'dewbloom'))return;}
  if(has('lumenBulb'))for(r of [1,3])if(!g.grid[r][5]&&t>25&&put(r,5,'lumenBulb'))return;
  if(has('stonecap'))for(r of order)if(threat[r]&&!g.grid[r][6]&&!es.some(function(e){return e.row===r&&e.x<C.LAWN_X+760;})&&put(r,6,'stonecap'))return;
  for(r of order)if(!g.grid[r][2]&&put(r,2,'pipPod'))return;
  if(t>40&&dews===5)for(r of order)if(!g.grid[r][1]&&has('stonecap')&&t<75&&put(r,1,'dewbloom'))return;
  var A=has('twinPod')?'twinPod':'pipPod',B=has('prismLily')?'prismLily':(has('frostThistle')?'frostThistle':A);
  for(r of order)if(!g.grid[r][3]&&put(r,3,A))return;
  for(r of order)if(!g.grid[r][4]&&put(r,4,B))return;
 }
 g.update=function(dt){if(g.state==='PLAYING'&&(n++%15)===0)think();return orig.apply(g,arguments);};
};})();
