import { Run } from '../models/Run.js';

// Establish the new uniqueness constraint before retiring the narrower one.
export async function ensureRunIndexes(model = Run) {
  await model.createIndexes();
  const indexes = await model.collection.indexes();
  const replacement = indexes.find(index => index.name === 'unique_workflow_file');
  if (!replacement?.unique) throw new Error('Workflow run index unavailable');
  const legacy = indexes.find(index => index.name === 'projectId_1_sha_1_testFile_1' &&
    index.unique && Object.keys(index.key).join(',') === 'projectId,sha,testFile');
  if (legacy) await model.collection.dropIndex(legacy.name);
}
