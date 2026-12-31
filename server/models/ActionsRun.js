import mongoose from 'mongoose';
import { Run } from './Run.js';

// Each hosted job has a unique ID, including GitHub reruns.
const schema = Run.schema.clone();
schema.clearIndexes();
// A successful initial execution is distinct from a five-pass retry batch.
schema.path('status').enum('passed');
schema.add({
  jobId: { type: Number, required: true },
  workflowRunId: { type: Number, required: true },
  branch: String,
});
schema.index({projectId:1,jobId:1,testFile:1},{unique:true});
schema.index({projectId:1,createdAt:-1});
export const ActionsRun = mongoose.model('ActionsRun',schema);
