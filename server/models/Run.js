import mongoose from 'mongoose';

export const RUN_STATUSES = [
  'received',
  'running',
  'flaky',
  'consistently_failing',
  'not_reproduced',
  'error',
];

const runSchema = new mongoose.Schema(
  {
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true,
    },
    sha: {
      type: String,
      required: true,
      trim: true,
    },
    testFile: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: RUN_STATUSES,
      default: 'received',
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

runSchema.index({ projectId: 1, sha: 1, testFile: 1 }, { unique: true });
runSchema.index({ projectId: 1, createdAt: -1 });

export const Run = mongoose.model('Run', runSchema);
