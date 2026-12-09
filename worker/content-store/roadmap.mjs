import {check, idPattern} from './catalog.mjs';

const key = 'roadmap/v1/plan.json';
const leaseDuration = 90 * 60 * 1000;
const kinds = ['story','tranche','feature'];

export async function roadmapOperation(store, credential, action, input) {
  check(credential.scopes.includes('read'),403,'Roadmap access requires read scope.');
  if (action === 'list') {
    const object = await store.get(key);
    const plan = object ? await object.json() : {items:[],notes:{}};
    for (const task of plan.items) if (task.lease) delete task.lease.id;
    return plan;
  }
  check(credential.scopes.includes('write'),403,'Roadmap changes require write scope.');
  if (action === 'seed') {
    check(credential.scopes.includes('maintain'),403,'Roadmap import requires maintenance scope.');
    check(input && Array.isArray(input.items) && input.items.length<=4000 &&
      input.items.every(item=>idPattern.test(item?.id ?? '') && kinds.includes(item.kind) &&
        !Object.hasOwn(item,'lease')),422,'Invalid roadmap import.');
    const keys = input.items.map(item=>item.kind+'/'+item.id);
    check(new Set(keys).size===keys.length,422,'Repeated roadmap item ID.');
    check(await store.put(key,JSON.stringify(input),null),409,'Roadmap is already initialized.');
    return {items:input.items.length};
  }
  check(['claim','renew','release','complete','put'].includes(action),404,'Unknown roadmap operation.');
  const {kind,id,lease,release,item} = input ?? {};
  check(kinds.includes(kind) && (action==='claim' && id===undefined || idPattern.test(id ?? '')),
    422,'Supply a task kind and valid ID.');
  for (let attempt=0;attempt<8;attempt++) {
    const object = await store.get(key);
    check(object,409,'Import the roadmap before claiming tasks.');
    const plan = await object.json();
    const now = Date.now();
    const available = task=>task.status==='planned' && !(task.lease?.expiresAt>now);
    const index = plan.items.findIndex(task=>task.kind===kind &&
      (id ? task.id===id : available(task)));
    let task = plan.items[index];
    if (action==='put') {
      check(item && typeof item.title==='string' && item.title.trim() && (!task || available(task)),
        409,'Only available tasks can be edited.');
      const {lease:ignored,...fields} = item;
      task = {...fields,kind,id,status:'planned'};
    } else {
      check(task,404,'Roadmap task unavailable.');
      if (action==='claim') {
        check(available(task),409,'Task is claimed or already delivered.');
        task.lease = {id:crypto.randomUUID(),holder:credential.id,expiresAt:now+leaseDuration};
      } else {
        check(task.lease && task.lease.id===lease && task.lease.holder===credential.id &&
          task.lease.expiresAt>now,409,'Claim is expired or held by another session.');
        if (action==='renew') task.lease.expiresAt = now+leaseDuration;
        else {
          delete task.lease;
          if (action==='complete') {
            check(typeof release==='string' && /^[a-f0-9]{64}$/.test(release),422,'Published release ID required.');
            check(await store.get('browser/v1/releases/'+release),422,'Browser release not found.');
            task.status='finished';
            task.releaseId=release;
          }
        }
      }
    }
    if (index<0) plan.items.push(task);
    else plan.items[index]=task;
    if (await store.put(key,JSON.stringify(plan),object.version)) return task;
  }
  check(false,409,'Roadmap changed concurrently. Retry the operation.');
}
