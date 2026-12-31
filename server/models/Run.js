import mongoose from 'mongoose';

export const RUN_STATUSES = [
  'received',
  'running',
  'flaky',
  'consistently_failing',
  'not_reproduced',
  'error',
];

export const MAX_ATTEMPT_LOG_CHARS = 4_000;

const attemptSchema = new mongoose.Schema(
  {
    number: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    passed: {
      type: Boolean,
      required: true,
    },
    durationMs: {
      type: Number,
      required: true,
      min: 0,
    },
    log: {
      type: String,
      default: '',
      maxlength: MAX_ATTEMPT_LOG_CHARS,
    },
  },
  {
    _id: false,
  },
);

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
    workflowRunId: { type: Number, min: 1 },
    workflowRunAttempt: { type: Number, min: 1 },
    lastDeliveryAt: Date,
    attempts: {
      type: [attemptSchema],
      default: [],
    },
    errorMessage: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  },
);

// Missing run fields on older reports retain their original deduplication key.
runSchema.index(
  { projectId: 1, sha: 1, testFile: 1, workflowRunId: 1, workflowRunAttempt: 1 },
  { unique: true, name: 'unique_workflow_file' },
);
runSchema.index({ projectId: 1, createdAt: -1 });

export const Run = mongoose.model('Run', runSchema);
