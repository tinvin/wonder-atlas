import {serviceFailure, serviceStatus} from './diagnostics.mjs';
import {passcodeAccess} from './passcode.mjs';
import {contentApi, mintAgentAccess} from './content-store/http.mjs';
import {BrowserProjection} from './content-store/browser.mjs';
import {Catalog, ContentError, idPattern} from './content-store/catalog.mjs';
import {r2Store} from './content-store/r2.mjs';
import {flagKey,flagRoute,validateFlag} from './flags.mjs';
import {viewRoute} from './views.mjs';
import {publishFrontend,frontendAsset,frontendStatus} from './frontend.mjs';
import {publisherStatus,publisherProgress,publisherComplete,publisherList,enqueuePublisher,publisherDispatch,narrationJob} from './content-store/publisher-queue.mjs';

const githubIssuer = 'https://token.actions.githubusercontent.com';
const githubAudience = 'https://dj-wonder-atlas.vinm286.chatgpt.site/atlas-release';
const audienceClaim = 'tinvin/wonder-atlas/.github/workflows/atlas-content.yml@refs/heads/main';
const hash = /^[a-f0-9]{64}$/;
const revision = /^[a-f0-9]{40}$/;
const assetName = /^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+$/;
const contentTypes = {
  html:'text/html; charset=utf-8', css:'text/css; charset=utf-8',
  js:'text/javascript; charset=utf-8', webmanifest:'application/manifest+json',
  png:'image/png', webp:'image/webp', jpg:'image/jpeg', jpeg:'image/jpeg',
  avif:'image/avif', svg:'image/svg+xml', mp3:'audio/mpeg', m4a:'audio/mp4',
  ico:'image/x-icon', json:'application/json', gif:'image/gif', woff2:'font/woff2',
  txt:'text/plain; charset=utf-8'
};
const json = (data, status=200) => Response.json(data,{status,headers:{'cache-control':'no-store'}});
const utf8 = new TextEncoder();
const from64 = value => Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const decode = value => JSON.parse(new TextDecoder().decode(from64(value)));
const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
const claimKey = 'release/active.json';
const shardKey = id => 'release/shards/'+id;
const safeRoute = path => typeof path==='string' && assetName.test(path) &&
  !path.split('/').some(part=>part.startsWith('.')) && !!contentTypes[path.split('.').pop()?.toLowerCase()];
class RequestError extends Error {
  constructor(message,status=400) {
    super(message);
    this.status=status;
  }
}
function require(value,message,status) {
  if (!value) throw new RequestError(message,status);
}
async function boundedBody(request,max) {
  require(request.body,'Request body required.');
  const reader=request.body.getReader();
  const parts=[];
  let size=0;
  try {
    while (true) {
      const {value,done}=await reader.read();
      if (done) break;
      size+=value.length;
      require(size<=max,'Request body is too large.',413);
      parts.push(value);
    }
  } finally {
    await reader.cancel().catch(()=>{});
  }
  const bytes=new Uint8Array(size);
  let offset=0;
  for (const part of parts) {
    bytes.set(part,offset);
    offset+=part.length;
  }
  return bytes;
}
const bodyJSON = async (request,max) => JSON.parse(new TextDecoder().decode(await boundedBody(request,max)));

async function githubIdentity(request, repositoryId, workflow=audienceClaim) {
  try {
    const bearer=request.headers.get('authorization') ?? '';
    require(bearer.startsWith('Bearer ') && bearer.length<14000,'GitHub identity required.',401);
    const [header,payload,signature,...rest]=bearer.slice(7).split('.');
    require(header && payload && signature && !rest.length,'Invalid GitHub identity.',401);
    const {alg,kid}=decode(header);
    require(alg==='RS256' && typeof kid==='string','Unsupported GitHub identity.',401);
    const claims=decode(payload);
    const now=Date.now()/1000;
    require(claims.iss===githubIssuer && claims.aud===githubAudience &&
      typeof repositoryId==='string' && /^\d+$/.test(repositoryId) && claims.repository_id===repositoryId && claims.repository==='tinvin/wonder-atlas' &&
      claims.workflow_ref===workflow && claims.ref==='refs/heads/main' &&
      ['push','schedule','workflow_dispatch'].includes(claims.event_name) &&
      claims.runner_environment==='github-hosted' && revision.test(claims.sha) &&
      Number(claims.run_number)>0 && Number(claims.run_attempt)>0 &&
      typeof claims.exp==='number' && claims.exp>now && claims.nbf<=now+15 &&
      claims.iat>=now-600,'GitHub workflow is not authorized.',403);
    let keys;
    try {
      const jwks=await fetch(githubIssuer+'/.well-known/jwks',{cf:{cacheTtl:300},signal:AbortSignal.timeout(5000)});
      if (jwks.ok) keys=(await jwks.json()).keys;
    } catch {
      // The verifier is temporarily unavailable.
    }
    require(Array.isArray(keys),'GitHub identity could not be verified.',503);
    const key=keys.find(candidate=>candidate.kid===kid && candidate.kty==='RSA');
    require(key,'Unknown GitHub signing key.',401);
    const imported=await crypto.subtle.importKey('jwk',key,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
    require(await crypto.subtle.verify('RSASSA-PKCS1-v1_5',imported,from64(signature),utf8.encode(header+'.'+payload)),
      'Invalid GitHub signature.',401);
    return claims;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError('Invalid GitHub identity.',401);
  }
}

async function saveShard(request,bucket,id) {
  require(hash.test(id),'Invalid shard ID.');
  const existing=await bucket.head(shardKey(id));
  if (existing) return json({id,size:existing.size});
  const bytes=await boundedBody(request,12*1024*1024);
  require(bytes.length && await digest(bytes)===id,'Release shard checksum failed.',422);
  await bucket.put(shardKey(id),bytes);
  return json({id,size:bytes.length},201);
}

async function publish(request,bucket,identity) {
  const {files}=await bodyJSON(request,1_600_000);
  require(files && typeof files==='object' && !Array.isArray(files),'Release file manifest required.');
  const entries=Object.entries(files);
  require(entries.length>1500 && entries.length<8000,'Unexpected release file count.');
  for (const needed of ['/index.html','/atlas-content.js','/manifest.webmanifest','/picture-shelves.js','/hero.webp']) {
    require(Object.hasOwn(files,needed),'Release is missing '+needed+'.',422);
  }
  const sizes=new Map();
  for (const [path,file] of entries) {
    require(safeRoute(path) && file && hash.test(file.shard) &&
      Number.isSafeInteger(file.offset) && file.offset>=0 && Number.isSafeInteger(file.length) && file.length>0,
      'Invalid release path or byte range.',422);
    sizes.set(file.shard,Math.max(sizes.get(file.shard) ?? 0,file.offset+file.length));
  }
  require(sizes.size<=40,'Too many release shards.');
  for (const [id,bytes] of sizes) {
    const shard=await bucket.head(shardKey(id));
    require(shard?.size===bytes,'Release shard missing or truncated.',422);
  }
  const run=Number(identity.run_number), attempt=Number(identity.run_attempt);
  const existing=await bucket.get(claimKey);
  const prior=existing && await existing.json();
  if (prior && (prior.run>run || prior.run===run && prior.attempt>=attempt)) {
    require(prior.run===run && prior.attempt===attempt && prior.source===identity.sha,'A newer release is already live.',409);
    return json({run,source:prior.source,publishedAt:prior.publishedAt});
  }
  const publishedAt=new Date().toISOString();
  const document={source:identity.sha,run,attempt,publishedAt,files};
  const condition=existing ? {etagMatches:existing.etag} : new Headers({'If-None-Match':'*'});
  require(await bucket.put(claimKey,JSON.stringify(document),{onlyIf:condition}),
    'Another release changed production. Retry the release.',409);
  return json({run,source:identity.sha,publishedAt});
}

function rangeFor(request,length,etag) {
  const header=request.headers.get('range');
  const ifRange=request.headers.get('if-range');
  if (!header || ifRange && ifRange!==etag) return null;
  const match=/^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start=match[1]?Number(match[1]):Math.max(0,length-Number(match[2]));
  const end=match[1] && match[2]?Math.min(length-1,Number(match[2])):length-1;
  return Number.isSafeInteger(start) && start<=end && start<length?{start,end}:false;
}

function baselineAsset(request,env) {
  if (!env.ASSETS) return new Response('Not found',{status:404});
  const url=new URL(request.url);
  const path=url.pathname==='/index.html'?'/' : url.pathname;
  url.pathname='/__atlas_baseline'+path;
  return env.ASSETS.fetch(new Request(url,request));
}

async function browserShell(request,env,path,source) {
  const frontend=await frontendAsset(request,env,path);
  if (frontend) return frontend;
  if (env.ATLAS_APP_SHELL_ASSETS==='1' &&
      (path==='/' || /\.(?:html|js|css|webmanifest)$/.test(path))) {
    return baselineAsset(request,env);
  }
  return serve(request,env,path,source);
}

async function serve(request,env,path,legacySource) {
  if (path==='/') path='/index.html';
  const active=await env.BUCKET.get(legacySource?'release/browser-base/'+legacySource+'.json':claimKey);
  const release=active && await active.json();
  if (path==='/api/atlas-release') {
    return json(release?{source:release.source,run:release.run,publishedAt:release.publishedAt}:null);
  }
  const item=safeRoute(path) && release?.files[path];
  if (!item) return baselineAsset(request,env);
  const etag='"'+item.shard+'-'+item.offset+'-'+item.length+'"';
  const cacheHeaders={'cache-control':'public, no-cache',etag,'x-atlas-revision':release.source};
  const knownTags=request.headers.get('if-none-match')?.split(',').map(tag=>tag.trim().replace(/^W\//,''));
  if (knownTags?.some(tag=>tag==='*' || tag===etag)) return new Response(null,{status:304,headers:cacheHeaders});
  const range=rangeFor(request,item.length,etag);
  if (range===false) return new Response(null,{status:416,headers:{'content-range':'bytes */'+item.length}});
  const {start,end}=range ?? {start:0,end:item.length-1};
  const headers={
    'content-type':contentTypes[path.split('.').pop().toLowerCase()],
    'content-length':String(end-start+1),'accept-ranges':'bytes','x-content-type-options':'nosniff',
    ...cacheHeaders
  };
  if (range) headers['content-range']='bytes '+start+'-'+end+'/'+item.length;
  const body=request.method==='HEAD'?null:(await env.BUCKET.get(shardKey(item.shard),{
    range:{offset:item.offset+start,length:end-start+1}
  }))?.body;
  if (request.method!=='HEAD' && !body) {
    return env.ASSETS ? baselineAsset(request,env) : new Response('Release asset unavailable',{status:503});
  }
  return new Response(body,{status:range?206:200,headers});
}

const textField = {type:'string'};
const slugField = {type:'string',pattern:'^[a-z0-9]+(?:-[a-z0-9]+)*$',maxLength:96};
const linkField = {type:'string',format:'uri',maxLength:2048};
const fields = (properties,required=[]) => ({type:'object',properties,required,additionalProperties:false});
const list = (items,maxItems) => ({type:'array',items,minItems:1,maxItems});
const provenanceModel = /^[a-zA-Z0-9][a-zA-Z0-9 ._+:/()-]{0,79}$/;
const provenanceTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const provenanceFields = fields({
  model:{type:'string',maxLength:80,pattern:provenanceModel.source},
  generatedAt:{type:'string',format:'date-time',pattern:provenanceTimestamp.source}
},['model','generatedAt']);

export function validProvenance(value) {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 2 ||
      typeof value.model !== 'string' || value.model !== value.model.trim() || !provenanceModel.test(value.model) ||
      /^(unknown|unspecified|n\/?a|chatgpt)$/i.test(value.model) ||
      typeof value.generatedAt !== 'string' || value.generatedAt !== value.generatedAt.trim() ||
      value.generatedAt.startsWith('0000-') ||
      !provenanceTimestamp.test(value.generatedAt)) return false;
  const date = new Date(value.generatedAt);
  const normalized = value.generatedAt.includes('.')
    ? value.generatedAt : value.generatedAt.slice(0,-1) + '.000Z';
  return Number.isFinite(date.getTime()) && date.toISOString() === normalized;
}

const card = fields({
  id:slugField,title:textField,description:textField,fact:textField,source:linkField,narration:textField,provenance:provenanceFields,
  image:fields({download:linkField,alt:textField,source:linkField,credit:textField},['download','alt'])
},['id']);
const section = fields({
  id:slugField,title:textField,intro:textField,parent:{type:['string','null']},order:{type:'integer'},
  featured:list(slugField,3),shelves:list(fields({title:textField,cards:list(card,30)},['title','cards']),16)
},['id','shelves']);
const receiptId = {type:'string',pattern:'^[a-f0-9]{64}$'};
const tools = [
  {name:'submit_content_pack',description:'Submit a Wonder Atlas content pack for automatic validation and publication. Use ordered shelves, a parent route for child sections, and stable section and card IDs. For each image, provide a Wikimedia Commons file page or file redirect, or a reusable image URL from Wikimedia, NPS, NASA, NOAA, USGS or USFWS. Include image alt text, a separate factual source, and child-friendly narration. Intake verifies and downloads images. The receipt reports any skipped images. Set provenance to the actual authoring model and UTC generation time. Cards may override it when authored separately.',
    inputSchema:fields({provenance:provenanceFields,sections:list(section,8)},['provenance','sections'])},
  {name:'content_pack_status',description:'Check the current phase, timestamps, card count, GitHub run, and failure details for a submitted pack.',
    inputSchema:fields({id:receiptId},['id'])},
  {name:'list_content_packs',description:'List queued or finished Wonder Atlas packs without needing a receipt ID. Supports pagination.',
    inputSchema:fields({state:{type:'string',enum:['pending','finished']},limit:{type:'integer',minimum:1,maximum:25},cursor:{type:'string'},queue:{type:'string',enum:['current','legacy']}},[])},
  {name:'retry_content_pack',description:'Request intake for one queued pack by receipt ID without submitting another pack. Patch and resubmit content that has failed validation.',
    inputSchema:fields({id:receiptId},['id'])},
  {name:'content_publisher_status',description:'Check publisher availability, the last live release, and whether GitHub dispatch is configured.',
    inputSchema:fields({},[])}
];
const accessTool = {name:'content_access_token',
  description:'Issue a 24-hour full-access Wonder Atlas content API credential to the signed-in Site owner. Keep the credential in session memory and use it only at the Site API.',
  inputSchema:fields({})};

const catalogTool = {name:'content_record',description:'Read or edit one versioned Wonder Atlas catalog record. Use expectedVersion for edits and deletes. Set it to null when creating a record. Upload media first through the scoped content API.',
  inputSchema:fields({id:{type:'string',pattern:idPattern.source},
    action:{type:'string',enum:['get','put','delete','rollback']},version:receiptId,
    expectedVersion:{anyOf:[receiptId,{type:'null'}]},document:{type:'object',additionalProperties:true}},['id','action'])};

async function catalogToolCall(request,env,args) {
  require(idPattern.test(args.id ?? ''),'Invalid record ID.');
  const action=args.action;
  const method={get:'GET',put:'PUT',delete:'DELETE',rollback:'POST'}[action];
  require(['get','put','delete','rollback'].includes(action),'Invalid record operation.');
  const url=new URL('/api/atlas-content/records/'+args.id,request.url);
  const headers={};
  if (action==='get' && args.version!==undefined) {
    require(hash.test(args.version),'Invalid record version.');
    url.searchParams.set('version',args.version);
  }
  if (action!=='get') {
    require(args.expectedVersion===null && action==='put' || hash.test(args.expectedVersion ?? ''),
      'Expected record version required.');
    if (args.expectedVersion===null) headers['if-none-match']='*';
    else headers['if-match']='"'+args.expectedVersion+'"';
  }
  if (action==='rollback') url.pathname+='/rollback';
  const body=action==='put'?JSON.stringify(args.document):action==='rollback'?JSON.stringify({version:args.version}):undefined;
  return contentApi(new Request(url,{method,headers,body}),env,undefined,
    {id:'site-owner',scopes:['read','write','review']});
}

function owner(request,env) {
  const id=request.headers.get('oai-authenticated-user-id');
  const email=request.headers.get('oai-authenticated-user-email')?.toLowerCase();
  return !!(id && env.ATLAS_EDITOR_EMAIL && email===env.ATLAS_EDITOR_EMAIL.toLowerCase());
}

const feedbackId = /^[a-f0-9]{32}$/;
// Editor reports from pages cached before the public report control. They join the same private R2
// review queue as reader flags (flags/), under an all-zero browser ID, and are never sent to GitHub.
const editorClient = '0'.repeat(32);
const editorReasons = {photo:{accuracy:'wrong-picture',quality:'low-quality'},
  narration:{accuracy:'wrong-fact',quality:'sounds-wrong',pronunciation:'sounds-wrong'}};

async function feedback(request,env) {
  if (request.method==='GET') return json({editor:owner(request,env)});
  require(request.method==='POST','Method not allowed.',405);
  require(owner(request,env),'Editor sign-in required.',403);
  require(request.headers.get('origin')===new URL(request.url).origin,'Use the Wonder Atlas site to report feedback.',403);
  const input=await bodyJSON(request,10000);
  require(input && typeof input==='object' && !Array.isArray(input),'Invalid feedback.');
  const {id,kind,reason,type,scene}=input;
  require(typeof id==='string' && feedbackId.test(id) && ['card','story'].includes(type) &&
    typeof editorReasons[kind]?.[reason]==='string','Invalid feedback.');
  const field=(name,limit)=>typeof input[name]==='string' ? input[name].trim().slice(0,limit) : '';
  const asset=field('asset',200).replace(/^\/+/,'');
  const flag=validateFlag({kind:type,target:field('item',120).replace(/[^A-Za-z0-9_.:-]+/g,'-').replace(/^[^A-Za-z0-9]+/,''),
    position:Number.isInteger(scene) ? 'scene-'+scene : '',clientId:editorClient,reason:editorReasons[kind][reason],
    [kind==='photo'?'image':'audio']:/^[A-Za-z0-9_][A-Za-z0-9_/.-]*$/.test(asset) ? asset : '',
    route:/^#[A-Za-z0-9_/.:-]*$/.test(field('route',180)) ? field('route',180) : '',
    title:field('title',160),text:field('line',1200),note:field('note',300)});
  const now=new Date();
  await r2Store(env.BUCKET).put(await flagKey(now.toISOString().slice(0,10),flag),
    JSON.stringify({version:2,...flag,editor:true,receivedAt:now.toISOString()}),null);
  return json({id},202);
}

function validLink(raw) {
  try {
    const url=new URL(raw);
    return typeof raw==='string' && raw.length<=2048 && url.protocol==='https:' &&
      !url.username && !url.password && !url.port;
  } catch {
    return false;
  }
}
function checkFields(value,schema,message) {
  require(value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).every(key=>Object.hasOwn(schema.properties,key)),message);
}
function verifyPack(args) {
  checkFields(args,tools[0].inputSchema,'Expected pack provenance and a sections array.');
  require(validProvenance(args.provenance),'Supply provenance with a specific model and a UTC generatedAt timestamp.');
  require(Array.isArray(args.sections) && args.sections.length && args.sections.length<=8,'A pack needs one to eight sections.');
  let count=0;
  for (const data of args.sections) {
    checkFields(data,section,'Invalid section fields.');
    require(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.id) && typeof data.id==='string' && data.id.length<=96,
      'Each section needs a valid ID.');
    require(Array.isArray(data.shelves) && data.shelves.length && data.shelves.length<=16,'A section needs one to sixteen shelves.');
    for (const shelf of data.shelves) {
      checkFields(shelf,section.properties.shelves.items,'Invalid shelf fields.');
      require(typeof shelf.title==='string' && shelf.title.trim() && Array.isArray(shelf.cards) && shelf.cards.length,
        'Each shelf needs a title and cards.');
      for (const item of shelf.cards) {
        checkFields(item,card,'Invalid card fields.');
        if (item.provenance !== undefined) require(validProvenance(item.provenance),'Invalid card provenance.');
        require(typeof item.id==='string' && item.id.length<=96 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id),
          'Each card needs a valid ID.');
        if (item.source!==undefined) require(validLink(item.source),'A factual source must be an HTTPS link.');
        if (item.image!==undefined) {
          checkFields(item.image,card.properties.image,'Invalid image fields.');
        }
        count++;
      }
    }
  }
  require(count<=60,'Split packs larger than 60 cards.');
}
const queueKey = id => 'queue/pending/'+id+'.json';
const receiptKey = id => 'queue/receipts/'+id+'.json';
const dispatchKey = id => 'queue/dispatch/'+id+'.json';
const progressKey = id => 'queue/progress/'+id+'.json';
const githubRepo = 'tinvin/wonder-atlas';
const runUrl = run => /^\d+$/.test(String(run)) ? 'https://github.com/'+githubRepo+'/actions/runs/'+run : undefined;

async function storedJson(bucket,key) {
  return (await bucket.get(key))?.json();
}

function packSummary(entry) {
  return {
    submittedAt:entry.submittedAt,
    provenance:entry.pack.provenance,
    sections:entry.pack.sections.map(({id,title})=>({id,title})),
    cardCount:entry.pack.sections.flatMap(section=>section.shelves).reduce((sum,shelf)=>sum+shelf.cards.length,0)
  };
}

function githubHeaders(env) {
  return {Accept:'application/vnd.github+json',Authorization:'Bearer '+env.ATLAS_GITHUB_DISPATCH_TOKEN,
    'User-Agent':'WonderAtlas','X-GitHub-Api-Version':'2026-03-10'};
}

async function triggerIntake(env,id) {
  const attemptedAt = new Date().toISOString();
  const result = await requestIntake(env,id);
  const dispatch = {...result,attemptedAt,runUrl:runUrl(result.run)};
  await env.BUCKET.put(dispatchKey(id),JSON.stringify(dispatch));
  return dispatch;
}

function requestIntake(env,id) {
  return requestWorkflow(env,{import_packs:true,pack_id:id},{id});
}

async function requestWorkflow(env,inputs,details) {
  if (!env.ATLAS_GITHUB_DISPATCH_TOKEN) return {state:'fallback',reason:'dispatch_not_configured'};
  try {
    const response = await fetch(
      'https://api.github.com/repos/tinvin/wonder-atlas/actions/workflows/atlas-content.yml/dispatches',
      {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers:{...githubHeaders(env),'Content-Type':'application/json'},
        body:JSON.stringify({ref:'main',inputs})
      }
    );
    if (response.ok) {
      const details = response.status===200 ? await response.json().catch(()=>null) : null;
      return {state:'requested',run:details?.workflow_run_id};
    }
    console.warn('Wonder Atlas dispatch rejected', {...details,status:response.status});
    return {state:'fallback',reason:'github_rejected_dispatch',httpStatus:response.status};
  } catch {
    console.warn('Wonder Atlas dispatch could not be confirmed', details);
  }
  return {state:'fallback',reason:'github_dispatch_unconfirmed'};
}

async function workflowState(env,run) {
  if (!runUrl(run)) return;
  if (!env.ATLAS_GITHUB_DISPATCH_TOKEN) return {lookup:'not_configured'};
  try {
    const response = await fetch('https://api.github.com/repos/'+githubRepo+'/actions/runs/'+run,{
      headers:githubHeaders(env),redirect:'error',signal:AbortSignal.timeout(5000)
    });
    if (response.ok) {
      const {status,conclusion,updated_at:updatedAt} = await response.json();
      return {status,conclusion,updatedAt};
    }
    return {lookup:'github_rejected_lookup',httpStatus:response.status};
  } catch {
    return {lookup:'github_lookup_unavailable'};
  }
}

const terminalStatus = receipt => ({...receipt,phase:receipt.status,runUrl:runUrl(receipt.run)});

async function modernStatus(env,id,checkRun=true) {
  const modern=await publisherStatus(r2Store(env.BUCKET),id);
  const workflow=checkRun && modern.status!=='unknown' ? await workflowState(env,modern.run) : undefined;
  if (['running','queued'].includes(modern.status) && workflow?.status==='completed') return {...modern,status:'interrupted',workflow};
  return {...modern,workflow};
}

async function retryPublisher(env,id) {
  const status=await modernStatus(env,id);
  if (!['queued','failed','interrupted'].includes(status.status)) return status;
  if (status.phase==='dispatch_requested' && !status.workflow?.conclusion &&
      Date.now()-Date.parse(status.dispatch.attemptedAt)<120000) return status;
  const dispatch={...await requestWorkflow(env,{id},{id}),attemptedAt:new Date().toISOString()};
  await publisherDispatch(r2Store(env.BUCKET),id,dispatch);
  return {...await modernStatus(env,id,false),dispatch};
}

async function packStatus(env,id,checkRun) {
  const bucket = env.BUCKET;
  const modern=await modernStatus(env,id,checkRun);
  if (modern.status!=='unknown') return modern;
  const receipt = await storedJson(bucket,receiptKey(id));
  if (receipt) return terminalStatus(receipt);
  const [entry,dispatch,progress] = await Promise.all([
    storedJson(bucket,queueKey(id)),storedJson(bucket,dispatchKey(id)),storedJson(bucket,progressKey(id))
  ]);
  if (!entry) {
    const completed = await storedJson(bucket,receiptKey(id));
    return completed ? terminalStatus(completed) : {id,status:'unknown',phase:'unknown'};
  }
  const currentProgress = progress && (!dispatch || progress.updatedAt>=dispatch.attemptedAt ||
    String(progress.run)===String(dispatch.run)) ? progress : undefined;
  const run = currentProgress?.run ?? dispatch?.run;
  const workflow = checkRun ? await workflowState(env,run) : undefined;
  let phase = currentProgress?.phase ?? (dispatch?.state==='requested' ? 'dispatch_requested' : 'queued');
  if (workflow?.status==='in_progress' && phase!=='publishing') phase='importing';
  if (workflow?.status==='completed' && workflow.conclusion!=='success') phase='intake_interrupted';
  if (workflow?.status==='completed' && workflow.conclusion==='success' && phase!=='publishing') phase='awaiting_publish_receipt';
  return {id,status:'queued',phase,...packSummary(entry),dispatch,progress:currentProgress,workflow,runUrl:runUrl(run)};
}

async function mcp(request,env) {
  const data=await bodyJSON(request,190000);
  const reply = result => json({jsonrpc:'2.0',id:data.id ?? null,result});
  const toolResult = (result,isError=false) => reply({content:[{type:'text',text:JSON.stringify(result)}],isError});
  if (data.method==='server/discover') return reply({supportedVersions:['2026-07-28'],capabilities:{tools:{}}});
  if (data.method==='initialize') return reply({
    protocolVersion:data.params?.protocolVersion ?? '2025-11-25',capabilities:{tools:{}},
    serverInfo:{name:'Wonder Atlas Publisher',version:'1.0.0'}
  });
  if (data.method==='notifications/initialized') return new Response(null,{status:202});
  if (data.method==='tools/list') return reply({tools: [
    ...tools,
    ...(env.ATLAS_CONTENT_AGENT_HASHES ? [catalogTool] : []),
    ...(env.ATLAS_FULL_AGENT_ACCESS === '1' ? [accessTool] : [])
  ]});
  if (data.method!=='tools/call') return json({jsonrpc:'2.0',id:data.id ?? null,error:{code:-32601,message:'Method not found.'}});
  if (!owner(request,env)) return toolResult({error:'Only the Wonder Atlas owner can manage content packs.'},true);
  try {
    const args=data.params.arguments ?? {};
    if (data.params.name===accessTool.name && env.ATLAS_FULL_AGENT_ACCESS === '1') {
      return toolResult(await mintAgentAccess(env));
    }
    if (data.params.name==='content_record' && env.ATLAS_CONTENT_AGENT_HASHES) {
      const result=await catalogToolCall(request,env,args);
      return toolResult(await result.json(),!result.ok);
    }
    if (data.params.name==='submit_content_pack') {
      verifyPack(args);
      const pack={version:1,provenance:args.provenance,sections:args.sections};
      if (env.ATLAS_STORAGE_CUTOVER==='r2') {
        const {id}=await enqueuePublisher(r2Store(env.BUCKET),utf8.encode(JSON.stringify({
          kind:'card',name:'submitted-pack.json',source:JSON.stringify(pack)
        })));
        return toolResult(await retryPublisher(env,id));
      }
      const id=await digest(utf8.encode(JSON.stringify(pack)));
      const prior=await env.BUCKET.get(receiptKey(id));
      if (prior) return toolResult(await prior.json());
      await env.BUCKET.put(queueKey(id),JSON.stringify({id,submittedAt:new Date().toISOString(),pack}),
        {onlyIf:new Headers({'If-None-Match':'*'})});
      const dispatch=await triggerIntake(env,id);
      return toolResult({...await packStatus(env,id,false),intake:dispatch.state,site:'https://dj-wonder-atlas.vinm286.chatgpt.site/'});
    }
    if (data.params.name==='content_pack_status') {
      require(typeof args.id==='string' && hash.test(args.id),'Supply the receipt ID.');
      const status=await packStatus(env,args.id,true);
      return toolResult(status);
    }
    if (data.params.name==='retry_content_pack') {
      require(typeof args.id==='string' && hash.test(args.id),'Supply the receipt ID.');
      const modern=await publisherStatus(r2Store(env.BUCKET),args.id);
      if (modern.status!=='unknown') return toolResult(await retryPublisher(env,args.id));
      const status=await packStatus(env,args.id,true);
      if (status.status!=='queued' || status.phase==='importing' ||
          (status.workflow?.status && status.workflow.status!=='completed')) return toolResult(status);
      await triggerIntake(env,args.id);
      return toolResult(await packStatus(env,args.id,false));
    }
    if (data.params.name==='list_content_packs') {
      const {state='pending',limit=10,cursor,queue='current'} = args;
      require(['pending','finished'].includes(state) && Number.isInteger(limit) && limit>=1 && limit<=25 &&
        (cursor===undefined || (typeof cursor==='string' && cursor.length<=2048)) && ['current','legacy'].includes(queue),'Invalid state, limit, or cursor.');
      if (env.ATLAS_STORAGE_CUTOVER==='r2' && queue!=='legacy') {
        const page=await publisherList(env.BUCKET,{state,limit,cursor});
        const items=await Promise.all(page.ids.map(id=>packStatus(env,id,false)));
        return toolResult({state,items,nextCursor:page.nextCursor});
      }
      const prefix = state==='pending' ? 'queue/pending/' : 'queue/receipts/';
      const page = await env.BUCKET.list({prefix,limit,cursor});
      const items = await Promise.all(page.objects.map(object=>packStatus(env,object.key.slice(prefix.length,-5),false)));
      return toolResult({state,items,nextCursor:page.truncated ? page.cursor : null});
    }
    if (data.params.name==='content_publisher_status') {
      const release = await storedJson(env.BUCKET,claimKey).catch(()=>null);
      const dispatchConfigured = Boolean(env.ATLAS_GITHUB_DISPATCH_TOKEN);
      return toolResult({dispatchConfigured,workflowUrl:'https://github.com/'+githubRepo+'/actions/workflows/atlas-content.yml',
        fallbackCadenceMinutes:60,services:await serviceStatus(env),release:release ? {source:release.source,publishedAt:release.publishedAt,runUrl:runUrl(release.run)} : null});
    }
    return toolResult({error:'Unknown Wonder Atlas tool.'},true);
  } catch (error) {
    if (error instanceof RequestError || error instanceof ContentError) return toolResult({error:error.message},true);
    throw error;
  }
}

async function actionsPublisher(request,env,identity) {
  const url=new URL(request.url);
  const [, , , resource,id,action]=url.pathname.split('/');
  const method=request.method;
  const storage=r2Store(env.BUCKET);
  const base='publisher/v1/';
  if (resource==='queue') {
    if (method==='POST' && !id) {
      // The only job Actions may queue itself: feature narration for the active release and this revision.
      const input=await bodyJSON(request,256);
      require(input?.kind==='narration' && Object.keys(input).length===1,'Actions can queue feature narration only.',403);
      const active=await new BrowserProjection(storage,new Catalog(storage)).status();
      require(active?.enabled,'An active browser release is required.',409);
      return json(await enqueuePublisher(storage,narrationJob(active.id,identity.sha)),202);
    }
    if (method==='GET' && !id) {
      const page=await env.BUCKET.list({prefix:base+'pending/',limit:20});
      const ids=page.objects.map(object=>object.key.slice((base+'pending/').length));
      const pending=await Promise.all(ids.map(async id=>await storage.get(base+'receipts/'+id)?null:id));
      return json({ids:pending.filter(Boolean)});
    }
    require(hash.test(id ?? ''),'Invalid publishing job ID.');
    if (method==='POST' && action==='progress') return json(await publisherProgress(storage,id,await bodyJSON(request,1024),identity));
    require(!action,'Invalid publishing queue operation.');
    if (method==='GET') {
      require(await storage.get(base+'pending/'+id) && !(await storage.get(base+'receipts/'+id)),'Publishing job is not pending.',404);
      const object=await storage.get(base+'sources/'+id);
      return new Response(object?.body,{status:object?200:404,headers:{'cache-control':'private, no-store'}});
    }
    if (method==='POST') {
      const {release}=await bodyJSON(request,1024);
      return json(await publisherComplete(storage,id,release,identity));
    }
  }
  if (resource==='narration' && hash.test(id ?? '') && !action) {
    const key=base+'narration/'+id;
    if (method==='GET') {
      const found=await storage.get(key);
      return new Response(found?.body,{status:found?200:404,headers:{'cache-control':'private, no-store'}});
    }
    if (method==='PUT') {
      const data=await boundedBody(request,16*1024*1024);
      require(data.length,'Empty narration is unsupported.');
      await storage.put(key,data,null);
      return json({id});
    }
  }
  if (resource==='pronunciation' && method==='GET' && !id) {
    const catalog=new Catalog(storage);
    const {revision}=await catalog.record('publisher-pronunciation');
    require(revision.document.visibility==='restricted' && Array.isArray(revision.document.data?.entries),
      'Private pronunciation overrides are unavailable.',404);
    return json(revision.document.data.entries);
  }
  const pending= url.searchParams.get('job');
  require(hash.test(pending ?? '') && await storage.get(base+'pending/'+pending),'Publishing job is not pending.',403);
  const validRecord=resource==='records' && /^browser-[a-f0-9]{64}$/.test(id ?? '');
  // Feature narration reads the explorer and Voyage datasets; the publisher can never change them.
  const permitted=(resource==='browser-release' && !id && ['GET','POST'].includes(method)) ||
    (resource==='browser-preview' && !id && method==='GET' &&
      /^(?:\/(?:audio|media)\/|\/(?:atlas-content|stories-data|quiz-bank|reading-data|cutaway-data|how-it-works-data|scale-data|voyage-data|core-data|images|expansion-photos|expansion|astro-data|astro-photos|atlas-volume2|atlas-volume2-art|immune-data|immune-art)\.js$)/.test(url.searchParams.get('path') ?? '')) ||
    (resource==='blobs' && hash.test(id ?? '') && !action && method==='PUT') ||
    (validRecord && (!action && ['GET','PUT'].includes(method) || action==='media' && method==='GET'));
  require(permitted,'Publisher operation is outside its scope.',403);
  url.pathname=url.pathname.replace('/api/atlas-actions/','/api/atlas-content/');
  if (resource==='browser-release' && method==='POST') {
    const value=await bodyJSON(request,512*1024);
    require(!value.promote && !value.pause && value.audience===undefined &&
      Array.isArray(value.changes) && value.changes.length &&
      value.changes.every(change=>/^browser-[a-f0-9]{64}$/.test(change?.record ?? '') &&
        /^(?:\/(?:audio|media)\/|\/(?:atlas-content|stories-data|quiz-bank|reading-data)\.js$)/.test(change?.path ?? '')),
      'Publisher can update content on the active release only.',403);
    request=new Request(url,{method,headers:{'content-type':'application/json'},body:JSON.stringify(value)});
  } else request=new Request(url,request);
  const finalizing=resource==='browser-release' && method==='POST';
  if (finalizing) {
    require(await storage.put(base+'finalizing/'+pending,'publish',null),'Job already finalizing.',409);
    if (!(await storage.get(base+'pending/'+pending)) || await storage.get(base+'receipts/'+pending)) {
      await storage.delete(base+'finalizing/'+pending);
      throw new RequestError('Publishing job is no longer pending.',409);
    }
  }
  try {
    const result=await contentApi(request,env,(route,source)=>browserShell(new Request(new URL(route,url)),env,route,source),
      {id:'github-publisher',scopes:['read','review','preview','write','upload']});
    if (finalizing && result.ok) {
      const {id:release}=await result.clone().json();
      require(hash.test(release ?? ''),'Published release ID missing.',503);
      // A committed pointer wins over cancellation, even if the runner stops before verification.
      await storage.put(base+'receipts/'+pending,JSON.stringify({id:pending,release,run:String(identity.run_id ?? ''),finishedAt:new Date().toISOString()}),null);
    }
    return result;
  } finally {
    if (finalizing) await storage.delete(base+'finalizing/'+pending);
  }
}

async function queue(request,env,id) {
  if (id && request.method==='GET' && hash.test(id)) {
    const entry = await storedJson(env.BUCKET,queueKey(id));
    return json({items:entry ? [entry] : []});
  }
  if (!id && request.method==='GET') {
    const {objects}=await env.BUCKET.list({prefix:'queue/pending/',limit:25});
    const pending=await Promise.all(objects.map(async entry=>{
      const object=await env.BUCKET.get(entry.key);
      return object?.json();
    }));
    return json({items:pending.filter(Boolean).sort((a,b)=>a.submittedAt.localeCompare(b.submittedAt)).slice(0,10)});
  }
  if (request.method==='POST' && hash.test(id ?? '')) {
    const result=await bodyJSON(request,8000);
    require(['importing','publishing','live','failed'].includes(result.status),'Invalid pack result.');
    const existing=await storedJson(env.BUCKET,queueKey(id));
    if (!existing) return json({id,status:'already recorded'});
    if (['importing','publishing'].includes(result.status)) {
      await env.BUCKET.put(progressKey(id),JSON.stringify({phase:result.status,run:result.run,updatedAt:new Date().toISOString()}));
      return json({id,status:result.status});
    }
    await env.BUCKET.put(receiptKey(id),JSON.stringify({
      id,status:result.status,...packSummary(existing),finishedAt:new Date().toISOString(),
      run:result.run,detail:String(result.detail ?? '').slice(0,1000)
    }));
    await env.BUCKET.delete(queueKey(id));
    await env.BUCKET.delete(dispatchKey(id));
    await env.BUCKET.delete(progressKey(id));
    return json({id,status:result.status});
  }
  return json({error:'Unknown intake route.'},404);
}

const router = {
  async fetch(request,env,context,browserSession=false) {
    const path=new URL(request.url).pathname;
    try {
      if (path.startsWith('/api/atlas-content/') &&
          (env.ATLAS_CONTENT_AGENT_HASHES || env.ATLAS_CONTENT_EXTERNAL_AGENT ||
           env.ATLAS_CONTENT_PUBLISHER || env.ATLAS_FULL_AGENT_ACCESS === '1')) {
        return await contentApi(request,env,(route,source)=>browserShell(new Request(new URL(route,request.url)),env,route,source),undefined,
          {status:id=>modernStatus(env,id),retry:id=>retryPublisher(env,id)});
      }
      if (path==='/mcp' && request.method==='POST') return await mcp(request,env);
      if (path==='/api/atlas-feedback') return await feedback(request,env);
      if (path==='/api/atlas-flags') return await flagRoute(request,env,bodyJSON);
      if (path==='/api/atlas-views') return await viewRoute(request,env,bodyJSON);
      if (path==='/api/atlas-actions/frontend') {
        const identity=await githubIdentity(request,env.ATLAS_ACTIONS_REPOSITORY_ID,
          'tinvin/wonder-atlas/.github/workflows/atlas-frontend.yml@refs/heads/main');
        require(identity.environment==='wonder-atlas-production' &&
          ['push','workflow_dispatch'].includes(identity.event_name),'Frontend production workflow required.',403);
        if (request.method==='GET') return json(await frontendStatus(env));
        if (request.method==='POST') return json(await publishFrontend(env,identity,await bodyJSON(request,8*1024*1024)));
        return new Response(null,{status:405});
      }
      if (path.startsWith('/api/atlas-actions/')) {
        const identity=await githubIdentity(request,env.ATLAS_ACTIONS_REPOSITORY_ID);
        require(identity.environment==='wonder-atlas-production' &&
          ['schedule','workflow_dispatch'].includes(identity.event_name),'Production workflow job required.',403);
        return await actionsPublisher(request,env,identity);
      }
      if (path.startsWith('/api/atlas-ci/')) {
        require(env.ATLAS_STORAGE_CUTOVER!=='r2','Legacy Actions publication is disabled.',410);
        const identity=await githubIdentity(request,'1484984528');
        const [, , , operation,id]=path.split('/');
        if (operation==='shards' || operation==='publish') {
          require(identity.environment==='wonder-atlas-production','Production workflow job required.',403);
        }
        if (operation==='shards' && id && request.method==='PUT') return await saveShard(request,env.BUCKET,id);
        if (operation==='publish' && request.method==='POST') return await publish(request,env.BUCKET,identity);
        if (operation==='queue') return await queue(request,env,id);
        return json({error:'Unknown release route.'},404);
      }
      const passcodeViewer=browserSession && env.ATLAS_BROWSER_PASSCODE_ACCESS==='1';
      if (path==='/_atlas-activate-release') {
        if (request.method!=='POST') return new Response(null,{status:405});
        require(passcodeViewer && request.headers.get('origin')===new URL(request.url).origin,
          'An unlocked browser is required.',403);
        const input=await bodyJSON(request,1024);
        const expected=input?.expected;
        require(typeof expected==='string' && hash.test(expected) && expected===env.ATLAS_BROWSER_APPROVED_RELEASE &&
          env.ATLAS_BROWSER_CATALOG==='1','This release is not approved for activation.',403);
        const store=r2Store(env.BUCKET);
        const browser=new BrowserProjection(store,new Catalog(store));
        const stage=await browser.status();
        require(stage?.id===expected && stage.audience==='owner' && !stage.enabled,'The staged release changed.',412);
        const readShell=(route,source)=>browserShell(new Request(new URL(route,request.url)),env,route,source);
        const release=await browser.publish(expected,[],'passcode-cutover',true,async (files,source)=>{
          const [html,sw]=await Promise.all([readShell('/',source),readShell('/sw.js',source)]);
          require(html.ok && sw.ok,'Current browser shell unavailable.',503);
          browser.verifyShell(await html.text(),await sw.text(),files);
        },'owner');
        return json(release,201);
      }
      if (request.method!=='GET' && request.method!=='HEAD') return new Response(null,{status:405});
      // The content manager page (dist/cms.html) ships with the code shell.
      if (path==='/cms' || path==='/cms/') return new Response(null,{status:302,headers:{location:'/cms.html','cache-control':'no-store'}});
      if (env.ATLAS_BROWSER_CATALOG==='1' && path==='/api/atlas-release') {
        // Report the release browsers actually receive, not the latest legacy publication.
        const store=r2Store(env.BUCKET);
        const active=await new BrowserProjection(store,new Catalog(store)).active();
        if (active?.enabled) {
          return json({source:active.legacySource ?? null,browserRelease:active.id,publishedAt:active.publishedAt,frontend:await frontendStatus(env)});
        }
      }
      if (env.ATLAS_BROWSER_CATALOG==='1') {
        const store=r2Store(env.BUCKET);
        const browser=new BrowserProjection(store,new Catalog(store));
        const result=await browser.fetch(request,path,source=>{
          const original=['/','/index.html','/sw.js'].includes(path)
            ? new Request(request.url,{headers:{'cache-control':'no-cache'}}) : request;
          return browserShell(original,env,path,source);
        },owner(request,env) || passcodeViewer);
        if (result) return result;
      }
      return await browserShell(request,env,path);
    } catch (error) {
      if (error instanceof RequestError) {
        if (error.status===503 && error.message==='GitHub identity could not be verified.') {
          return serviceFailure(request,error.message,'github_verifier_unavailable');
        }
        return json({error:error.message},error.status);
      }
      if (error instanceof ContentError) {
        if (error.status===503) return serviceFailure(request,error.message,'storage_read_failed');
        return json({error:error.message},error.status);
      }
      if (error instanceof SyntaxError) return json({error:'Invalid JSON.'},400);
      if (env.ATLAS_BROWSER_CATALOG!=='1' && !path.startsWith('/api/') && path!=='/mcp' && env.ASSETS) return baselineAsset(request,env);
      return serviceFailure(request,'Wonder Atlas storage is unavailable.','operation_failed');
    }
  }
};


export default {
  async fetch(request,env,context) {
    if (!env.ATLAS_PASSCODE_SHA256 && !env.ATLAS_PASSCODE_SESSION_KEY) return router.fetch(request,env,context);
    try {
      const access=await passcodeAccess(request,env,boundedBody);
      if (access) return access;
      const response=await router.fetch(request,env,context,true);
      const headers=new Headers(response.headers);
      // Keep revalidation and offline-friendly caching, but never in shared caches.
      const cache=response.headers.get('cache-control') ?? '';
      headers.set('cache-control',/no-store/.test(cache) ? 'private, no-store'
        : 'private, '+(cache.replace(/\b(?:public|private)\b\s*,?\s*/g,'').trim() || 'no-cache'));
      return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
    } catch (error) {
      const status=error instanceof RequestError ? error.status : 503;
      return new Response('Atlas access is temporarily unavailable.',{status,headers:{'cache-control':'private, no-store'}});
    }
  }
};
