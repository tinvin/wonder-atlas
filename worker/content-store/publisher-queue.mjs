import {check, digestPattern, sha256} from './catalog.mjs';

export const publisherBase = 'publisher/v1/';
const key = (kind,id) => publisherBase+kind+'/'+id;
const stages = ['start','read-job','read-release','prepare-card','prepare-story','prepare-structure','prepare-quiz','prepare-reading',
  'prepare-narration','images','narration-cache','narration-setup','narration','narration-upload','publish','verify-narration','complete-job'];
const reasons = ['timeout','command_failed','api_error','invalid_input','image_preparation','narration_missing',
  'identity_unavailable','network_error','file_missing','narration_pacing','release_changed','unexpected'];
export const publisherKinds = ['card','story','structure','quiz','reading','narration'];

const validId = id => check(typeof id==='string' && digestPattern.test(id),400,'Invalid publishing job ID.');
const getJson = async (store,kind,id) => (await store.get(key(kind,id)))?.json();
const runUrl = run => /^\d+$/.test(String(run)) ? 'https://github.com/tinvin/wonder-atlas/actions/runs/'+run : undefined;

export async function enqueuePublisher(store,source) {
  const entry=JSON.parse(new TextDecoder().decode(source));
  check(entry && publisherKinds.includes(entry.kind) && typeof entry.name==='string' &&
    /^[a-z0-9-]{1,96}\.(md|json)$/.test(entry.name) && typeof entry.source==='string',422,'Invalid publishing job.');
  const id=await sha256(source);
  await store.put(key('sources',id),source,null);
  const pending=!(await store.get(key('receipts',id)));
  if (pending) await store.put(key('pending',id),id,null);
  return {id,pending};
}

// The feature narration job for one browser release and code revision. Queued by the publisher's own
// Actions identity, so each new release or revision is checked once; a finished job is not queued again.
export function narrationJob(release,revision) {
  check(digestPattern.test(release ?? '') && /^[a-f0-9]{40}$/.test(revision ?? ''),422,'Invalid narration job.');
  return new TextEncoder().encode(JSON.stringify({kind:'narration',name:'feature-narration.json',
    source:JSON.stringify({release,revision})}));
}

// Receipts are authoritative, including jobs completed before progress was introduced.
export async function publisherStatus(store,id) {
  validId(id);
  const [receipt,pending,progress,source,dispatch] = await Promise.all([
    getJson(store,'receipts',id),store.get(key('pending',id)),getJson(store,'progress',id),
    store.get(key('sources',id)),getJson(store,'dispatch',id)
  ]);
  if (!receipt && !pending && !source) return {id,status:'unknown',phase:'unknown'};
  const metadata = source ? await source.json() : {};
  const {kind,name} = metadata;
  const base = {id,kind,name,submittedAt:source?.uploaded?.toISOString?.()};
  if (receipt?.status==='cancelled') return {...base,...receipt,phase:'cancelled'};
  if (receipt) {
    const run=receipt.run ?? progress?.run;
    return {...base,status:'published',phase:'published',release:receipt.release,
      finishedAt:receipt.finishedAt,run,runUrl:runUrl(run),progress};
  }
  if (!pending) return {...base,status:'unknown',phase:'unknown'};
  const awaiting=dispatch?.state==='requested' && (!progress || dispatch.attemptedAt>progress.updatedAt);
  const run=awaiting?dispatch.run:progress?.run;
  return {...base,status:awaiting?'queued':progress?.status ?? 'queued',
    phase:awaiting?'dispatch_requested':progress?.stage ?? 'queued',
    progress,dispatch,run,runUrl:runUrl(run)};
}

// Remember dispatch so agents can follow a retry before the runner starts.
export async function publisherDispatch(store,id,dispatch) {
  validId(id);
  const path=key('dispatch',id);
  for(let i=0;i<8;i++){
    const prior=await store.get(path);
    if(await store.put(path,JSON.stringify(dispatch),prior?.version??null)) return;
  }
  check(false,409,'Dispatch changed concurrently.');
}

export async function publisherSource(store,id) {
  validId(id);
  const source=await store.get(key('sources',id));
  check(source,404,'Publishing source not found.');
  return source.json();
}

// Only authenticated production Actions identities can call this. No free text,
// paths, content or credentials may enter progress or public diagnostic logs.
export async function publisherProgress(store,id,input,identity) {
  validId(id);
  const {stage,status,reason} = input ?? {};
  check(stages.includes(stage) && ['running','failed'].includes(status) &&
    (status==='failed' ? reasons.includes(reason) : reason===undefined),422,'Invalid publishing progress.');
  check(await store.get(key('pending',id)) && !await store.get(key('receipts',id)),404,'Publishing job is not pending.');
  const run=String(identity.run_id ?? '');
  const runNumber=Number(identity.run_number), attempt=Number(identity.run_attempt);
  check(/^\d+$/.test(run) && Number.isSafeInteger(runNumber) && runNumber>0 &&
    Number.isSafeInteger(attempt) && attempt>0,422,'Invalid publishing run identity.');
  const path=key('progress',id);
  for(let i=0;i<8;i++) {
    const previous=await store.get(path);
    const prior=previous && await previous.json();
    if(prior && (prior.runNumber>runNumber || (prior.runNumber===runNumber && prior.attempt>attempt))) {
      return prior;
    }
    const same=prior?.runNumber===runNumber && prior.attempt===attempt;
    const now=new Date().toISOString();
    if(same && prior.status==='failed') return prior;
    const record={stage,status,reason,run,runNumber,attempt,
      startedAt:same?prior.startedAt:now,updatedAt:now};
    if(await store.put(path,JSON.stringify(record),previous?.version??null)) return record;
  }
  check(false,409,'Progress changed concurrently.');
}

export async function publisherComplete(store,id,release,identity) {
  validId(id);
  check(digestPattern.test(release ?? ''),422,'Missing published release ID.');
  check(await store.get('browser/v1/releases/'+release),422,'Browser release not found.');
  const receipt={id,release,run:String(identity.run_id ?? ''),finishedAt:new Date().toISOString()};
  const prior=await getJson(store,'receipts',id);
  if(prior) {
    check(prior.release===release,409,'Publishing job already completed with another release.');
    await store.delete(key('pending',id));
    return prior;
  }
  check(await store.get(key('pending',id)),404,'Publishing job is not pending.');
  const saved=await store.put(key('receipts',id),JSON.stringify(receipt),null);
  if(!saved) {
    const existing=await getJson(store,'receipts',id);
    check(existing?.release===release,409,'Publishing job already completed with another release.');
  }
  await store.delete(key('pending',id));
  return (await getJson(store,'receipts',id));
}

export async function publisherList(bucket,{state='pending',limit=10,cursor}={}) {
  check(['pending','finished'].includes(state) && Number.isInteger(limit) && limit>=1 && limit<=25 &&
    (cursor===undefined || typeof cursor==='string' && cursor.length<=2048),400,'Invalid queue list parameters.');
  const prefix=publisherBase+(state==='pending'?'pending/':'receipts/');
  const page=await bucket.list({prefix,limit,cursor});
  return {ids:page.objects.map(object=>object.key.slice(prefix.length)).filter(id=>digestPattern.test(id)),
    nextCursor:page.truncated?page.cursor:null};
}

export async function publisherCancel(store,id,reason,actor) {
  validId(id);
  check(typeof reason==='string' && reason.trim() && reason.length<=1000,422,'Supply a cancellation reason.');
  const prior=await getJson(store,'receipts',id);
  if (prior) return publisherStatus(store,id);
  check(await store.get(key('pending',id)),404,'Publishing job is not pending.');
  check(await store.put(key('finalizing',id),'cancel',null),409,'Job is finalizing; retry after publication finishes.');
  try {
    const receipt={id,status:'cancelled',reason:reason.trim(),by:actor,finishedAt:new Date().toISOString()};
    if (!await store.put(key('receipts',id),JSON.stringify(receipt),null)) return publisherStatus(store,id);
    await store.delete(key('pending',id));
    return publisherStatus(store,id);
  } finally {await store.delete(key('finalizing',id));}
}
