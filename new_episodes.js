(function(){
'use strict';
if(window.__ne_plugin)return;window.__ne_plugin=true;

var CK='ne_cache2',TTL=30*60*1000,MAXS=40,GRACE_DAYS=7;
var BTN=null,LIST=[],ALL=[],NPREV=0,NANN=false,BUSY=false,WAIT=[],TOASTT=null;

var TR={
  uk:{title:'Нові серії',one:'НОВА СЕРІЯ',many:'НОВІ СЕРІЇ',cont:'ПРОДОВЖИТИ',fin:'ОСТАННЯ СЕРІЯ СЕЗОНУ',t1:'Вийшла нова серія: ',tn:'Вийшли нові серії у серіалах: ',none:'Нових серій немає',nohist:'В історії ще немає серіалів',check:'Перевіряю серіали…',next:'Наступна: '},
  ru:{title:'Новые серии',one:'НОВАЯ СЕРИЯ',many:'НОВЫЕ СЕРИИ',cont:'ПРОДОЛЖИТЬ',fin:'ПОСЛЕДНЯЯ СЕРИЯ СЕЗОНА',t1:'Вышла новая серия: ',tn:'Вышли новые серии в сериалах: ',none:'Новых серий нет',nohist:'В истории пока нет сериалов',check:'Проверяю сериалы…',next:'Следующая: '},
  en:{title:'New episodes',one:'NEW EPISODE',many:'NEW EPISODES',cont:'CONTINUE',fin:'SEASON FINALE',t1:'New episode: ',tn:'New episodes in series: ',none:'No new episodes',nohist:'No series in history yet',check:'Checking series…',next:'Next: '}
};
function lang(){var l='uk';try{l=Lampa.Storage.get('language','uk')||'uk'}catch(e){}return TR[l]?l:(l==='be'?'ru':'en')}
function T(k){return TR[lang()][k]}

/* ---------- кеш відповідей TMDB ---------- */
function loadCache(){try{return JSON.parse(localStorage.getItem(CK))||{}}catch(e){return{}}}
function saveCache(c){try{localStorage.setItem(CK,JSON.stringify(c))}catch(e){}}

/* ---------- серіали з історії Lampa ---------- */
function isTV(c){return !!(c&&c.id&&(c.name||c.original_name||c.first_air_date||c.number_of_seasons))}
function histTV(){var h=[];try{h=Lampa.Favorite.get({type:'history'})||[]}catch(e){}return h.filter(isTV).slice(0,MAXS)}

/* ---------- запит до TMDB ---------- */
function fetchInfo(card,cb){
  var url;
  try{url=Lampa.TMDB.api('tv/'+card.id+'?api_key='+Lampa.TMDB.key()+'&language='+(lang()==='uk'?'uk':lang()))}catch(e){return cb(null)}
  function ok(j){
    if(!j||!j.last_episode_to_air)return cb(null);
    var le=j.last_episode_to_air,nx=j.next_episode_to_air,sa='';
    var S=(j.seasons||[]).filter(function(s){return s.season_number>0}).map(function(s){
      if(s.season_number===le.season_number)sa=s.air_date||'';
      return{n:s.season_number,c:s.episode_count||0}
    });
    cb({
      ts:Date.now(),
      last:{s:le.season_number,e:le.episode_number,d:le.air_date||''},
      nx:nx?{s:nx.season_number,e:nx.episode_number,d:nx.air_date||''}:null,
      sa:sa,
      status:j.status||'',
      seasons:S
    });
  }
  try{var net=new Lampa.Reguest();net.silent(url,ok,function(){cb(null)})}
  catch(e){fetch(url).then(function(r){return r.json()}).then(ok).catch(function(){cb(null)})}
}

/* ---------- чи серіал «живий» (виходять / щойно вийшли серії) ---------- */
function isLive(info,n){
  var L=info.last,N=info.nx;
  /* у календарі є наступна серія цього ж сезону — сезон іде, це «нова серія» */
  if(N&&N.s===L.s)return true;
  /* сезон уже весь вийшов. Єдиний виняток — ти йшов(ла) в ногу з виходом
     і лишилась рівно одна непереглянута серія (фінал, що вийшов щойно) */
  if(n!==1||!L.d)return false;
  var days=(Date.now()-new Date(L.d).getTime())/864e5;
  if(days>GRACE_DAYS)return false;
  /* увесь сезон вийшов одним днем (бінж) — це «продовжити» */
  if(L.e>1&&info.sa&&info.sa===L.d)return false;
  return 2;
}

/* ---------- чи дивилась ця серія (як у самій Lampa: хеш + Timeline) ---------- */
function seen(titles,s,e){
  for(var i=0;i<titles.length;i++){
    var h=Lampa.Utils.hash([s,s>10?':':'',e,titles[i]].join(''));
    var v=Lampa.Timeline.view(h);
    if(v&&(v.percent>0||v.time>0))return true;
  }
  return false;
}
/* є непереглянуті серії після останньої, яку ти починав(ла) дивитись */
function calc(card,info){
  var lv;
  var titles=[],S=info.seasons.slice().sort(function(a,b){return a.n-b.n}),L=info.last,ws=0,we=0,i,e,n=0,next;
  [card.original_title,card.original_name,card.name,card.title].forEach(function(t){if(t&&titles.indexOf(t)<0)titles.push(t)});
  for(i=S.length-1;i>=0&&!ws;i--){
    var s=S[i];if(s.n>L.s)continue;
    var top=s.n===L.s?L.e:s.c;
    for(e=top;e>=1;e--)if(seen(titles,s.n,e)){ws=s.n;we=e;break}
  }
  if(!ws)return null;
  if(ws===L.s&&we>=L.e)return null;
  S.forEach(function(s){
    if(s.n<ws||s.n>L.s)return;
    var from=s.n===ws?we:0,to=s.n===L.s?L.e:s.c;
    if(to>from)n+=to-from;
  });
  if(n<1)return null;
  var cs=0;S.forEach(function(s){if(s.n===ws)cs=s.c});
  if(ws===L.s||we<cs)next={s:ws,e:we+1};
  else{next={s:L.s,e:1};for(i=0;i<S.length;i++)if(S[i].n>ws){next={s:S[i].n,e:1};break}}
  lv=isLive(info,n);
  return{n:n,next:next,last:L,live:!!lv,fin:lv===2};
}

/* ALL — усе для сторінки (спочатку нові, потім «продовжити»);
   LIST — тільки «живі» серіали: саме вони йдуть у маркер і повідомлення */
function recompute(){
  var c=loadCache(),live=[],cont=[];
  try{histTV().forEach(function(card){
    var i=c[card.id];if(!i)return;
    var r=calc(card,i);if(!r)return;
    (r.live?live:cont).push({card:card,r:r});
  })}catch(e){}
  ALL=live.concat(cont);LIST=live;updateUI();return ALL;
}

/* ---------- оновлення з мережі (до 3 запитів одночасно) ---------- */
function refresh(force,done){
  if(done)WAIT.push(done);
  if(BUSY)return;BUSY=true;
  var c=loadCache(),need=histTV().filter(function(x){return force||!c[x.id]||Date.now()-c[x.id].ts>TTL}),idx=0,act=0;
  function fin(){BUSY=false;saveCache(c);recompute();var w=WAIT;WAIT=[];w.forEach(function(f){try{f()}catch(e){}})}
  function pump(){
    if(idx>=need.length&&!act)return fin();
    while(act<3&&idx<need.length)(function(card){
      idx++;act++;
      fetchInfo(card,function(info){if(info)c[card.id]=info;else if(c[card.id])c[card.id].ts=Date.now();act--;pump()});
    })(need[idx]);
  }
  if(!need.length)return fin();
  pump();
}

/* ---------- кнопка «кіноплівка» у шапці + рожеве повідомлення ---------- */
var ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="2" width="18" height="20" rx="2"/><path d="M7 2v20M17 2v20M3 7h4M3 12h4M3 17h4M17 7h4M17 12h4M17 17h4"/></svg>';
function toast(txt){
  var t=$('.ne-toast');if(!t.length)t=$('<div class="ne-toast"></div>').appendTo('body');
  t.text(txt).show();
  var r=BTN&&BTN[0]?BTN[0].getBoundingClientRect():{bottom:60,right:window.innerWidth-40};
  t.css({top:Math.round(r.bottom+12)+'px',right:Math.max(8,Math.round(window.innerWidth-r.right-8))+'px'});
  clearTimeout(TOASTT);TOASTT=setTimeout(function(){t.hide()},7000);
}
function updateUI(){
  var n=LIST.length;
  if(BTN){BTN.find('.ne-count').text(n).css('display',n?'block':'none');BTN.toggleClass('has',!!n)}
  var busy=false;try{busy=Lampa.Player&&Lampa.Player.opened&&Lampa.Player.opened()}catch(e){}
  if(n>0&&(n>NPREV||!NANN)&&BTN&&!busy){
    NANN=true;
    toast(n===1?T('t1')+(LIST[0].card.name||LIST[0].card.title||''):T('tn')+n);
  }
  NPREV=n;
}
function addButton(){
  if(BTN&&$.contains(document.documentElement,BTN[0]))return true;
  var bar=$('.head__actions');if(!bar.length)return false;
  BTN=$('<div class="head__action selector ne-btn" title="'+T('title')+'">'+ICON+'<div class="ne-count"></div></div>');
  var anchor=bar.find('.notice--icon,.open--notice').first();
  if(!anchor.length)anchor=bar.find('.open--settings').first();
  if(anchor.length)anchor.before(BTN);else bar.append(BTN);
  var lock=0;
  BTN.on('hover:enter click',function(){if(Date.now()-lock<400)return;lock=Date.now();openPage()});
  return true;
}
function openPage(){
  try{var a=Lampa.Activity.active();if(a&&a.component==='ne_page'){return}}catch(e){}
  Lampa.Activity.push({url:'',title:T('title'),component:'ne_page',page:1});
}

/* Navigator у різних збірках Lampa — або глобальний, або Lampa.Navigator */
function nav(){return window.Navigator||(window.Lampa&&Lampa.Navigator)||null}

/* ---------- горизонтальна картка серіалу ---------- */
function esc(t){return $('<div></div>').text(t==null?'':String(t)).html()}
function img(path,size){
  if(!path)return '';
  try{return Lampa.TMDB.image('t/p/'+size+path)}catch(e){return 'https://image.tmdb.org/t/p/'+size+path}
}
function rowEl(c,r){
  var title=c.name||c.title||c.original_name||'',orig=c.original_name||c.original_title||'';
  var poster=img(c.poster_path,'w185'),back=img(c.backdrop_path,'w780');
  var year=((c.first_air_date||c.release_date||'')+'').slice(0,4);
  var genres=(c.genres||[]).map(function(g){return g&&g.name?g.name:''}).filter(Boolean).slice(0,3).join(', ');
  var rate=parseFloat(c.vote_average||0);
  var badge=r.live?(r.fin?T('fin'):(r.n===1?T('one'):T('many'))):T('cont');
  var cls=r.live?(r.fin?'fin':''):'cont';
  var nxt=T('next')+'S'+r.next.s+' E'+r.next.e+(r.live&&r.n>1?' +'+(r.n-1):'');
  var meta=[];if(year)meta.push(esc(year));meta.push(esc(nxt));
  var h='<div class="selector ne-row">'
    +'<div class="ne-row__bg"'+(back?' style="background-image:url('+back+')"':'')+'></div>'
    +'<div class="ne-row__poster"'+(poster?' style="background-image:url('+poster+')"':'')+'></div>'
    +'<div class="ne-row__info">'
      +'<div class="ne-row__title">'+esc(title)+'</div>'
      +(orig&&orig!==title?'<div class="ne-row__sub">('+esc(orig)+')</div>':'')
      +(genres?'<div class="ne-row__sub">'+esc(genres)+'</div>':'')
      +'<div class="ne-row__meta">'+meta.join(' · ')+'</div>'
    +'</div>'
    +'<div class="ne-row__side">'
      +'<div class="ne-badge '+cls+'">'+esc(badge)+'</div>'
      +(rate>0?'<div class="ne-row__rate">★ '+rate.toFixed(1)+'</div>':'<div></div>')
    +'</div>'
  +'</div>';
  return $(h);
}

/* ---------- сторінка «Нові серії» ---------- */
function Page(object){
  var scroll=new Lampa.Scroll({mask:true,over:true,step:250}),html=$('<div></div>'),body=$('<div class="ne-list"></div>'),last,self=this;
  function build(){
    body.empty();
    var list=recompute();
    if(!list.length){
      var tv=histTV().length;
      body.append($('<div class="selector ne-empty">'+(tv?T('none'):T('nohist'))+'</div>'));
    }
    list.forEach(function(it){
      var c=it.card,r=it.r,el=rowEl(c,r);
      el.on('hover:focus',function(e){last=e.target;scroll.update($(e.target),true)});
      el.on('hover:enter',function(){
        Lampa.Activity.push({url:'',component:'full',id:c.id,method:'tv',card:c,source:c.source||'tmdb'});
      });
      body.append(el);
    });
    self.activity.loader(false);self.activity.toggle();
  }
  this.create=function(){
    self.activity.loader(true);
    if(scroll.minus)scroll.minus();
    scroll.append(body);html.append(scroll.render());
    refresh(false,build);
    return this.render();
  };
  this.start=function(){
    if(Lampa.Activity.active().activity!==self.activity)return;
    Lampa.Controller.add('ne_page',{
      toggle:function(){Lampa.Controller.collectionSet(scroll.render());Lampa.Controller.collectionFocus(last||false,scroll.render())},
      left:function(){var N=nav();if(N&&N.canmove('left'))N.move('left');else Lampa.Controller.toggle('menu')},
      right:function(){var N=nav();if(N&&N.canmove('right'))N.move('right')},
      up:function(){var N=nav();if(N&&N.canmove('up'))N.move('up');else Lampa.Controller.toggle('head')},
      down:function(){var N=nav();if(N&&N.canmove('down'))N.move('down')},
      back:function(){Lampa.Activity.backward()}
    });
    Lampa.Controller.toggle('ne_page');
  };
  this.pause=function(){};this.stop=function(){};
  this.render=function(){return html};
  this.destroy=function(){scroll.destroy();html.remove();body.remove()};
}

var CSS=''
+'.ne-btn{position:relative}'
+'.ne-btn svg,.ne-btn svg *{fill:none!important;stroke:currentColor}'
+'.ne-btn.has svg{color:#ff3d5a;filter:drop-shadow(0 0 .45em rgba(255,61,90,.95))}'
+'.ne-count{display:none;position:absolute;right:-.2em;top:-.2em;min-width:1.5em;height:1.5em;padding:0 .35em;box-sizing:border-box;border-radius:.75em;background:#ff3d5a;color:#fff;font-size:.8em;font-weight:800;line-height:1.5em;text-align:center;box-shadow:0 0 .8em rgba(255,61,90,.7)}'
+'.ne-toast{display:none;position:fixed;z-index:99999;white-space:nowrap;padding:.6em 1.1em;border-radius:.7em;background:#ff3d5a;color:#fff;font-size:1.35em;font-weight:800;box-shadow:0 0 1.6em rgba(255,61,90,.85),0 0 0 .1em rgba(255,255,255,.35)}'
+'.ne-list{padding:0 1.5em 1em}'
+'.ne-row{position:relative;display:flex;gap:1.1em;align-items:stretch;box-sizing:border-box;padding:.8em;margin:0 0 .8em;border-radius:1em;overflow:hidden;background:#2a2a2e;border:.15em solid transparent}'
+'.ne-row.focus{border-color:#fff}'
+'.ne-row__bg{position:absolute;left:0;top:0;right:0;bottom:0;background-size:cover;background-position:center;opacity:.45}'
+'.ne-row__bg:after{content:"";position:absolute;left:0;top:0;right:0;bottom:0;background:linear-gradient(90deg,rgba(0,0,0,.85),rgba(0,0,0,.45))}'
+'.ne-row__poster{position:relative;z-index:1;flex:none;width:6em;height:9em;border-radius:.6em;background-color:#3a3a40;background-size:cover;background-position:center}'
+'.ne-row__info{position:relative;z-index:1;flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center}'
+'.ne-row__title{font-size:1.3em;font-weight:700;line-height:1.2;margin-bottom:.2em}'
+'.ne-row__sub{font-size:.95em;opacity:.7;line-height:1.3}'
+'.ne-row__meta{margin-top:.5em;font-size:1em;opacity:.9}'
+'.ne-row__side{position:relative;z-index:1;flex:none;display:flex;flex-direction:column;align-items:flex-end;justify-content:space-between}'
+'.ne-row__rate{font-size:1.1em;font-weight:700;color:#ffd24d}'
+'.ne-badge{padding:.2em .6em;border-radius:.35em;background:#ff3d5a;color:#fff;font-size:.95em;font-weight:800;letter-spacing:.03em;white-space:nowrap;box-shadow:0 0 1em rgba(255,61,90,.55)}'
+'.ne-badge.cont{background:rgba(40,110,220,.95);box-shadow:0 0 1em rgba(40,110,220,.45)}'
+'.ne-empty{padding:1.2em 1.5em;font-size:1.5em;opacity:.7}';

function start(){
  $('<style></style>').text(CSS).appendTo('head');
  Lampa.Component.add('ne_page',Page);
  var tries=0,iv=setInterval(function(){
    if(addButton()||++tries>60){clearInterval(iv);if(BTN){updateUI();refresh(false)}}
  },500);
  setInterval(function(){addButton();refresh(false)},10*60*1000);
  setInterval(recompute,60*1000);
  try{Lampa.Player.listener.follow('destroy',function(){setTimeout(recompute,800)})}catch(e){}
}
var w=setInterval(function(){
  if(window.Lampa&&Lampa.Listener&&window.$&&Lampa.Component){
    clearInterval(w);
    if(window.appready)start();
    else Lampa.Listener.follow('app',function(e){if(e.type==='ready')start()});
  }
},200);
})();
