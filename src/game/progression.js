import {THREE_TOUCH_ABILITIES,THREE_TOUCH_TREES,availableTrees,availableRares,normalizeDeck} from './abilities.js';

const PROGRESSION_KEY='first-touch.progression.v1';
const validScore=value=>Number.isSafeInteger(value)&&value>=0;
const TREE_PRICE=100;
const milestoneTrees=THREE_TOUCH_TREES.filter(tree=>tree.unlockAt>0);
const milestones=THREE_TOUCH_ABILITIES.filter(ability=>ability.unlockAt).sort((a,b)=>a.unlockAt-b.unlockAt);
const statNames=['curve','power','luck'];
function statPoints(record) {
  const result={curve:0,power:0,luck:0};
  for(const name of statNames)if(validScore(record?.[name]))result[name]=record[name];
  result.luck=Math.min(80,result.luck);
  return result;
}
const nextPrice=rank=>10+rank;
const costOfRanks=ranks=>10*ranks+ranks*(ranks-1)/2;
function shopRecord(record) {
  const ranks=statPoints(record);
  const purchasedTrees=Array.isArray(record?.purchasedTrees)
    ?milestoneTrees.filter(tree=>record.purchasedTrees.includes(tree.id)||tree.previousId&&record.purchasedTrees.includes(tree.previousId)).map(tree=>tree.id)
    :[];
  // Older saves priced purchases by total ranks. Keep those goals spent.
  const spent=validScore(record?.spent)?record.spent:costOfRanks(ranks.curve+ranks.power+ranks.luck)+TREE_PRICE*purchasedTrees.length;
  return {...ranks,spent,purchasedTrees};
}
function reconcileShop(stored,mirror) {
  if(!stored||!mirror)return shopRecord(stored??mirror);
  const a=shopRecord(stored),b=shopRecord(mirror);
  const storedAhead=statNames.some(name=>a[name]>b[name])||a.purchasedTrees.some(id=>!b.purchasedTrees.includes(id));
  const mirrorAhead=statNames.some(name=>b[name]>a[name])||b.purchasedTrees.some(id=>!a.purchasedTrees.includes(id));
  // The local mirror may lead after offline purchases, or lag after a committed transaction.
  if(!storedAhead&&!mirrorAhead)return validScore(stored.spent)?a:b;
  if(!storedAhead)return b;
  if(!mirrorAhead)return a;
  for(const name of statNames){
    if(b[name]>a[name]){
      a.spent+=costOfRanks(b[name])-costOfRanks(a[name]);
      a[name]=b[name];
    }
  }
  for(const id of b.purchasedTrees)if(!a.purchasedTrees.includes(id)){
    a.purchasedTrees.push(id);
    a.spent+=TREE_PRICE;
  }
  return a;
}
function purchaseStat(stats,name,earned) {
  const price=nextPrice(stats[name]);
  if((name==='luck'&&stats.luck>=80)||earned-stats.spent<price)return null;
  return {...stats,[name]:stats[name]+1,spent:stats.spent+price};
}
function shopDatabase(factory) {
  if(!factory)return Promise.resolve(null);
  return new Promise(resolve=>{
    let request;
    try{request=factory.open(PROGRESSION_KEY+'.shop',1);}catch{resolve(null);return;}
    request.onupgradeneeded=()=>request.result.createObjectStore('stats');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>resolve(null);
    request.onblocked=()=>resolve(null);
  });
}
const liveWallets=new Set();
const ownerId=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const safeBrowserStorage=name=>{try{return globalThis[name];}catch{return null;}};

class FootballProgression {
  constructor(storage,options={}) {
    this.storage=storage===undefined?safeBrowserStorage('localStorage'):storage;
    this.highScore=0;this.epoch=0;this.allUnlocked=false;this.startupComplete=false;
    this.seen=new Set();
    this.merge(this.read());
    this.memory=new Map();
    this.knownKeys=new Set();
    this.owner=ownerId();
    this.activeRun=null;
    this.sequence=0;
    this.locks=Object.hasOwn(options,'locks')?options.locks:globalThis.navigator?.locks;
    this.session=Object.hasOwn(options,'session')?options.session:safeBrowserStorage('sessionStorage');
    this.walletWatches=new Map();
    this.shop=shopDatabase(this.storage&&storage===undefined?safeBrowserStorage('indexedDB'):null);
    this.recovery=Promise.all([this.recoverRuns(),this.restoreShop()]);
  }

  read() {
    try{return JSON.parse(this.storage?.getItem(PROGRESSION_KEY)||'null');}catch{return null;}
  }
  merge(record) {
    if(!validScore(record?.highScore))return false;
    const epoch=validScore(record.epoch)?record.epoch:0;
    if(epoch<this.epoch)return false;
    const reset=epoch>this.epoch;
    if(reset){this.clearRun();this.stopRecovery();this.epoch=epoch;this.highScore=0;this.allUnlocked=false;this.startupComplete=false;this.seen.clear();}
    const before=this.highScore,count=this.seen.size,all=this.allUnlocked,boot=this.startupComplete;
    this.highScore=Math.max(before,record.highScore);
    this.allUnlocked ||= record.allUnlocked===true;
    this.startupComplete ||= record.startupComplete===true;
    if(Array.isArray(record.seen)){
      for(const ability of milestones){const seen=record.seen.includes(ability.id)||(ability.previousId&&record.seen.includes(ability.previousId));
        // A tree can have been viewed before its milestone through a purchase.
        if((!ability.rare||ability.unlockAt<=this.highScore)&&seen)this.seen.add(ability.id);}
    }
    return reset||boot!==this.startupComplete||all!==this.allUnlocked||before!==this.highScore||count!==this.seen.size;
  }
  persist() {
    try {
      const record={highScore:this.highScore,seen:[...this.seen].sort()};
      if(this.epoch)record.epoch=this.epoch;
      if(this.allUnlocked)record.allUnlocked=true;
      if(this.startupComplete)record.startupComplete=true;
      this.storage?.setItem(PROGRESSION_KEY,JSON.stringify(record));
    } catch {}
  }
  refresh() {
    const record=this.read(),changed=this.merge(record);
    if(validScore(record?.highScore)&&(this.epoch>(record.epoch||0)||this.highScore>record.highScore||
      (this.allUnlocked&&record.allUnlocked!==true)||(this.startupComplete&&record.startupComplete!==true)||
      [...this.seen].some(id=>!Array.isArray(record.seen)||!record.seen.includes(id))))this.persist();
    return changed;
  }
  get unlockScore(){return this.highScore;}
  get randomTreeCost(){return TREE_PRICE;}
  get extraTreeIds(){
    return this.allUnlocked?milestoneTrees.map(tree=>tree.id):shopRecord(this.readCareer(this.careerKey('stats'))).purchasedTrees;
  }
  get trees(){return availableTrees(this.highScore,this.extraTreeIds);}
  get rares(){return availableRares(this.highScore);}
  get remainingTreeCount(){return THREE_TOUCH_TREES.length-this.trees.length;}
  get unseenIds(){
    const extra=this.extraTreeIds;
    return milestones.filter(a=>(a.unlockAt<=this.highScore||extra.includes(a.id))&&!this.seen.has(a.id)).map(a=>a.id);
  }

  recordScore(score) {
    const epoch=this.epoch;
    this.refresh();
    if(epoch!==this.epoch||!validScore(score)||score<=this.highScore)return [];
    const previous=this.highScore,extra=this.extraTreeIds;
    this.highScore=score;
    this.persist();
    return milestones.filter(a=>a.unlockAt>previous&&a.unlockAt<=score&&!extra.includes(a.id));
  }
  unlockAll() {
    this.refresh();
    if(this.allUnlocked)return;
    this.allUnlocked=true;
    this.persist();
  }
  finishStartup(epoch) {
    this.refresh();
    if(this.epoch!==epoch||this.startupComplete)return;
    this.startupComplete=true;
    this.persist();
  }
  reset() {
    this.refresh();
    this.stopRecovery();
    const prefix=this.careerKey(''),oldEpoch=this.epoch;
    this.clearRun();
    this.epoch++;
    this.highScore=0;this.allUnlocked=false;this.startupComplete=false;this.seen.clear();
    this.persist();

    for(const key of this.careerKeys(prefix)){
      this.memory.delete(key);this.knownKeys.delete(key);
      try{this.storage?.removeItem(key);}catch{}
    }
    // Old-generation entries are excluded immediately, including across reloads.
    void this.shop.then(db=>{if(db)db.transaction('stats','readwrite').objectStore('stats').delete(oldEpoch);}).catch(()=>{});
  }
  markSeen(ids) {
    const changed=this.refresh(),before=this.seen.size;
    for(const id of this.unseenIds)if(ids.includes(id))this.seen.add(id);
    if(this.seen.size===before)return changed;
    this.persist();
    return true;
  }

  careerKey(suffix){return PROGRESSION_KEY+'.career.'+this.epoch+'.'+suffix;}
  readCareer(key) {
    if(this.memory.has(key))return this.memory.get(key);
    try{return JSON.parse(this.storage?.getItem(key)||'null');}catch{return null;}
  }
  writeCareer(key,value) {
    this.knownKeys.add(key);
    try{if(this.storage){this.storage.setItem(key,JSON.stringify(value));this.memory.delete(key);return;}}catch{}
    this.memory.set(key,value);
  }
  careerKeys(prefix) {
    const keys=new Set(this.knownKeys);
    try{for(let i=0;i<this.storage?.length;i++){const key=this.storage.key(i);if(key)keys.add(key);}}catch{}
    return [...keys].filter(key=>key.startsWith(prefix));
  }
  get deck(){return normalizeDeck(this.readCareer(this.careerKey('deck')),this.highScore,this.extraTreeIds);}
  swapDeck(outId,inId) {
    this.refresh();
    const deck=this.deck;
    const field=deck.trees.includes(outId)?'trees':deck.rares.includes(outId)?'rares':null;
    if(!field||deck[field].includes(inId)||!this[field].some(ability=>ability.id===inId))return false;
    const next={...deck,[field]:deck[field].map(id=>id===outId?inId:id)};
    this.writeCareer(this.careerKey('deck'),next);
    return true;
  }
  get stats(){return Object.freeze(statPoints(this.readCareer(this.careerKey('stats'))));}
  get upgradeCosts(){
    const {curve,power,luck}=this.stats;
    return Object.freeze({curve:nextPrice(curve),power:nextPrice(power),luck:nextPrice(luck)});
  }
  get earnedGoals() {
    let earned=0;
    for(const key of this.careerKeys(this.careerKey('wallet.'))){
      const amount=this.readCareer(key)?.earned;
      if(validScore(amount))earned+=amount;
    }
    return earned;
  }
  get balance(){return Math.max(0,this.earnedGoals-shopRecord(this.readCareer(this.careerKey('stats'))).spent);}
  mirrorStats(epoch,stats) {
    if(!stats||epoch!==this.epoch||(this.read()?.epoch||0)>epoch)return;
    const key=this.careerKey('stats'),local=this.readCareer(key);
    const merged=reconcileShop(stats,local);
    if(local?.spent!==merged.spent||statNames.some(name=>local[name]!==merged[name])||
      merged.purchasedTrees.some(id=>!local?.purchasedTrees?.includes(id)))this.writeCareer(key,merged);
  }
  async restoreShop() {
    const epoch=this.epoch,db=await this.shop;
    if(!db)return;
    const stats=await new Promise(resolve=>{
      const tx=db.transaction('stats');
      const read=tx.objectStore('stats').get(epoch);
      read.onsuccess=()=>resolve(read.result);
      read.onerror=()=>resolve(null);
      tx.onabort=()=>resolve(null);
    }).catch(()=>null);
    this.mirrorStats(epoch,stats);
  }
  async buyStat(name) {
    if(!statNames.includes(name))return false;
    return !!(await this.purchase((stats,earned)=>{
      const next=purchaseStat(stats,name,earned);
      return next&&{next,award:true};
    }));
  }
  buyRandomTree(random=Math.random) {
    return this.purchase((stats,earned)=>{
      if(this.allUnlocked||earned-stats.spent<TREE_PRICE)return null;
      const pool=milestoneTrees.filter(tree=>tree.unlockAt>this.highScore&&!stats.purchasedTrees.includes(tree.id));
      if(!pool.length)return null;
      const award=pool[Math.floor(random()*pool.length)];
      const next={...stats,purchasedTrees:[...stats.purchasedTrees,award.id],spent:stats.spent+TREE_PRICE};
      return {next,award};
    });
  }
  async purchase(select) {
    const epoch=this.epoch,db=await this.shop;
    this.refresh();
    if(epoch!==this.epoch)return null;
    if(db){
      // localStorage can lag one renderer behind, even after a Web Lock hands
      // over. Read, price and grant under one durable IndexedDB transaction.
      const result=await new Promise(resolve=>{
        const tx=db.transaction('stats','readwrite'),store=tx.objectStore('stats');
        const read=store.get(epoch);
        let stats=null,award=null;
        read.onsuccess=()=>{
          this.refresh();
          if(epoch!==this.epoch)return;
          stats=reconcileShop(read.result,this.readCareer(this.careerKey('stats')));
          const purchased=select(stats,this.earnedGoals);
          if(!purchased)return;
          stats=purchased.next;
          store.put(stats,epoch);
          award=purchased.award;
        };
        tx.oncomplete=()=>resolve({stats,award});
        tx.onabort=()=>resolve({stats:null,award:null});
      }).catch(()=>({stats:null,award:null}));
      this.mirrorStats(epoch,result.stats);
      return epoch===this.epoch&&(this.read()?.epoch||0)<=epoch?result.award:null;
    }
    const buy=()=>{
      this.refresh();
      if(epoch!==this.epoch)return null;
      const key=this.careerKey('stats');
      const purchased=select(shopRecord(this.readCareer(key)),this.earnedGoals);
      if(!purchased)return null;
      this.writeCareer(key,purchased.next);
      return purchased.award;
    };
    return this.locks?this.locks.request(this.careerKey('shop'),buy).catch(()=>null):buy();
  }
  clearRun() {
    const run=this.activeRun;
    if(!run)return;
    this.activeRun=null;
    liveWallets.delete(run.key);

    run.release?.();
  }
  walletRecord(key) {
    const record=this.readCareer(key);
    return {earned:validScore(record?.earned)?record.earned:0,pending:validScore(record?.pending)?record.pending:0};
  }
  stopRecovery() {
    this.recoveryAbort?.abort();
    this.recoveryAbort=null;
    this.walletWatches?.clear();
  }
  recoverWallet(key,epoch) {
    const record=this.walletRecord(key);
    if(!record.pending||liveWallets.has(key)||this.epoch!==epoch||(this.read()?.epoch||0)>epoch)return;
    this.writeCareer(key,{earned:record.earned+record.pending,pending:0});
    this.onRecovered?.();
  }
  watchWallet(key) {
    if(!this.locks||!key?.startsWith(this.careerKey('wallet.'))||liveWallets.has(key))return;
    if(this.walletWatches.has(key))return this.walletWatches.get(key);
    if(!this.walletRecord(key).pending)return;
    const epoch=this.epoch;
    this.recoveryAbort??=new AbortController();
    // Closing a renderer can finish before its Web Lock is released. Queue behind
    // the owner once; release of a live or crashed run wakes every interested tab.
    const watch=this.locks.request(key,{signal:this.recoveryAbort.signal},()=>this.recoverWallet(key,epoch))
      .catch(()=>{}).finally(()=>this.walletWatches.delete(key));
    this.walletWatches.set(key,watch);
    return watch;
  }
  async recoverRuns() {
    const epoch=this.epoch;
    const prefix=this.careerKey('wallet.');
    let lastOwner=null;
    try{lastOwner=this.session?.getItem(PROGRESSION_KEY+'.tab');this.session?.setItem(PROGRESSION_KEY+'.tab',this.owner);}catch{}
    const pending=this.careerKeys(prefix).filter(key=>this.walletRecord(key).pending>0&&!liveWallets.has(key));
    if(this.locks&&pending.length) {
      // Short-lived recovery can populate the initial balance. A genuine live
      // run must never delay entry; its queued recovery still updates the menu.
      let timer;
      const grace=new Promise(resolve=>{timer=setTimeout(resolve,400);});
      try{await Promise.race([Promise.all(pending.map(key=>this.watchWallet(key))),grace]);}
      finally{clearTimeout(timer);}
    }else if(!this.locks&&lastOwner&&globalThis.performance?.getEntriesByType?.('navigation')[0]?.type==='reload'){
      this.recoverWallet(prefix+lastOwner,epoch);
    }
  }
  startRun() {
    this.refresh();
    if(this.activeRun)this.finishRun(this.activeRun.ticket,this.activeRun.score);
    const ticket=Object.freeze({owner:this.owner,epoch:this.epoch,id:++this.sequence});
    const key=this.careerKey('wallet.'+this.owner);
    const run={ticket,key,score:0,lease:!this.locks,release:null};
    this.activeRun=run;
    liveWallets.add(key);
    if(this.locks){
      this.locks.request(key,()=>{
        if(this.activeRun!==run)return;
        run.lease=true;
        this.savePending(run);
        return new Promise(resolve=>{run.release=resolve;});
      }).catch(()=>{if(this.activeRun===run){run.lease=true;this.savePending(run);}});
    }
    return ticket;
  }
  savePending(run) {
    if(!run.score||!run.lease)return;
    const record=this.walletRecord(run.key);
    if(run.score>record.pending)this.writeCareer(run.key,{earned:record.earned,pending:run.score});
  }
  trackRun(ticket,score) {
    const run=this.activeRun;
    if(!run||ticket!==run.ticket||!validScore(score)||score<=run.score)return false;
    this.refresh();
    if(this.activeRun!==run)return false;
    run.score=score;
    this.savePending(run);
    return true;
  }
  finishRun(ticket,score=0) {
    this.refresh();
    const run=this.activeRun;
    if(!run||ticket!==run.ticket)return 0;
    const amount=Math.max(run.score,validScore(score)?score:0);
    if(amount){const record=this.walletRecord(run.key);this.writeCareer(run.key,{earned:record.earned+amount,pending:0});}
    this.clearRun();
    return amount;
  }
}

export {FootballProgression,PROGRESSION_KEY};
