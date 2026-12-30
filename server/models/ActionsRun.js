import mongoose from 'mongoose';
import { Run } from './Run.js';

// Separate job IDs preserve repeated workflow runs on the same SHA without
// changing the existing webhook queue's per-commit deduplication.
const schema = Run.schema.clone();
schema.clearIndexes();
schema.add({
  jobId: { type: Number, required: true },
  workflowRunId: { type: Number, required: true },
  branch: String,
});
schema.index({projectId:1,jobId:1,testFile:1},{unique:true});
schema.index({projectId:1,createdAt:-1});
export const ActionsRun = mongoose.model('ActionsRun',schema);
