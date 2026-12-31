import { runChanged } from './progress.js';
import {gunzipSync} from 'node:zlib';
import { decryptToken } from '../config/crypto.js';
import { Project } from '../models/Project.js';
import { ActionsRun } from '../models/ActionsRun.js';
import { User } from '../models/User.js';
import { getGitHubHeaders, GITHUB_API_ORIGIN, FETCH_TIMEOUT_MS } from '../utils/github.js';
import { computeVerdict } from './dockerRunner.js';

// Only import from the connected repo that opted into the ReproTrace workflow.
export const repository = 'asimrana01/Sample_Repo';
const base = GITHUB_API_ORIGIN + '/repos/' + repository;
export function readReports(annotations) {
  const groups = new Map();
  for(const {message} of annotations){
    const match = /^REPROTRACE_V2 ([a-f0-9-]{36}) ([0-9]+) ([0-9]+) ([A-Za-z0-9+/=]{1,3500})$/.exec(message);
    if(!match) continue;
    const [,id,index,total,part] = match;
    if(+total > 32 || +index < 1 || +index > +total) continue;
    const group = groups.get(id) || {total:+total,parts:new Map()};
    if(group.total!==+total) continue;
    group.parts.set(+index,part);
    groups.set(id,group);
  }
  const reports=[];
  for(const {total,parts} of groups.values()) {
    if(parts.size!==total) continue;
    try {
      const payload = Array.from({length:total},(_,i)=>parts.get(i+1)).join('');
      const json = gunzipSync(Buffer.from(payload,'base64'),{maxOutputLength:128*1024}).toString('utf8');
      reports.push(parseReport(json));
    } catch {
      console.warn('Discarded invalid test report from Actions');
    }
  }
  return reports;
}

const interval = 30_000;
const synced = new Set();

function parseReport(message) {
  const {testFile, attempts, firstPass = false} = JSON.parse(message);
  if (typeof testFile !== 'string' || testFile.length>500 || !/^[\w./-]+\.test\.js$/.test(testFile)
    || testFile.startsWith('/') || testFile.includes('..')) throw Error('Invalid Actions test path');
  if (typeof firstPass !== 'boolean' || !Array.isArray(attempts) ||
      attempts.length !== (firstPass ? 1 : 5) || (firstPass && attempts[0]?.passed !== true)) {
    throw Error('Expected one explicit first pass or five retries');
  }
  const records = attempts.map(({number,passed,durationMs,log},i)=>{
    if (number!==i+1 || typeof passed!=='boolean' || !Number.isSafeInteger(durationMs)
        || durationMs<0 || typeof log!=='string') throw Error('Invalid Actions attempt');
    return {number,passed,durationMs,log:log.slice(-4000)};
  });
  return {testFile,attempts:records,status:firstPass ? 'passed' : computeVerdict(records)};
}

export async function syncActions() {
  const project = await Project.findOne({fullName:repository}).lean();
  if (!project) return;
  const owner = await User.findById(project.userId).select('+encryptedAccessToken').lean();
  if (!owner?.encryptedAccessToken) return;
  const headers = getGitHubHeaders(decryptToken(owner.encryptedAccessToken));
  async function get(path) {
    const response = await fetch(base+path,{headers,signal:AbortSignal.timeout(FETCH_TIMEOUT_MS),redirect:'error'});
    if (!response.ok) throw Error('GitHub Actions API HTTP '+response.status);
    return response.json();
  }

  // Import completed jobs after downtime, including first passes in mixed suites.
  const since = new Date(Math.max(+project.createdAt, +(project.actionsCheckedAt || 0) - 3600000));
  const checkedAt = new Date();
  for(let page=1; ;page++) {
    const path = '/actions/workflows/ci.yml/runs?status=completed&per_page=100&page='+page;
    const {workflow_runs: runs} = await get(path);
    for (const run of runs) {
      if (!['success', 'failure'].includes(run.conclusion)) continue;
      if (run.repository.id!==project.githubRepoId || Date.parse(run.updated_at)<since.getTime()) continue;
      const key = [project._id,run.id,run.run_attempt].join(':');
      if(synced.has(key)) continue;
      const {jobs} = await get('/actions/runs/'+run.id+'/attempts/'+run.run_attempt+'/jobs');
      for(const job of jobs.filter(j=>j.name==='ReproTrace Docker tests' && ['success', 'failure'].includes(j.conclusion))) {
        const checkId = job.check_run_url?.match(/\/check-runs\/(\d+)$/)?.[1];
        if(!checkId) throw Error('No GitHub check for job '+job.id);
        const annotations = await get('/check-runs/'+checkId+'/annotations?per_page=100');
        const results = readReports(annotations).filter(data =>
          job.conclusion === 'failure' || data.status === 'passed');
        if(!results.length && job.conclusion === 'failure') console.warn('No complete test report for Actions job '+job.id);
        for(const data of results) {
          const identity = {projectId:project._id,jobId:job.id,testFile:data.testFile};
          const saved = await ActionsRun.updateOne(identity,{$setOnInsert:{
            ...identity,...data,sha:job.head_sha,branch:run.head_branch,workflowRunId:run.id,workflowRunAttempt:run.run_attempt,
            createdAt:new Date(job.started_at),updatedAt:new Date(job.completed_at),
          }},{upsert:true,runValidators:true,timestamps:false});
          if (saved.upsertedCount) {
            runChanged(project);
            console.log('Imported Actions job',job.id,data.testFile,data.status);
          }
        }
      }
      synced.add(key);
      if(synced.size>1000) synced.delete(synced.values().next().value);
    }
    if(runs.length<100 || runs.every(run=>Date.parse(run.created_at)<+since)) break;
  }
  await Project.updateOne({_id:project._id},{$set:{actionsCheckedAt:checkedAt}});
}

// A refreshed OAuth token should not wait for the polling backoff to expire.
// Queue behind an existing poll so an old response cannot overwrite the new checkpoint.
let pending = Promise.resolve();
function scheduleSync() {
  pending = pending.catch(() => {}).then(syncActions);
  return pending;
}

export function resumeActionsSync(userId) {
  void Project.exists({ userId, fullName: repository }).then(connected => {
    if (!connected) return;
    hostedCache = undefined;
    return scheduleSync();
  }).catch(error => console.warn('Actions catch-up:', error.message));
}

export function startActionsSync() {
  let delay = interval;
  async function tick() {
    try {
      await scheduleSync();
      delay=interval;
    } catch(error) {
      console.warn('Actions sync:',error.message);
      delay=Math.min(delay*2,300000);
    } finally {
      setTimeout(tick,delay).unref();
    }
  }
  void tick();
}

let hostedCache;
export async function hostedActivity(project) {
  if (!project) return [];
  if (hostedCache?.id === String(project._id) && Date.now() < hostedCache.until) {
    return hostedCache.data;
  }
  const data = (async () => {
    const owner = await User.findById(project.userId).select('+encryptedAccessToken').lean();
    const headers = getGitHubHeaders(decryptToken(owner.encryptedAccessToken));
    const response = await fetch(base + '/actions/workflows/ci.yml/runs?status=in_progress&per_page=100',
      { headers, signal: AbortSignal.timeout(5000), redirect: 'error' });
    if (!response.ok) throw Error('GitHub activity unavailable');
    const { workflow_runs } = await response.json();
    return workflow_runs.filter(r => r.repository.id === project.githubRepoId)
      .map(r => ({ projectId: String(project._id), sha: r.head_sha, workflowRunId: r.id }));
  })();
  hostedCache = { id: String(project._id), until: Date.now() + 8000, data };
  return data;
}
