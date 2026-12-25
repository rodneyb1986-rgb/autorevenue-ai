'use strict';

const { isDeepStrictEqual } = require('node:util');

function studioError(status, message) {
  return Object.assign(new Error(message), { status });
}

function findRecord(records, target) {
  const id = target?.id;
  const matches = id != null
    ? records.filter(record => record.id != null && String(record.id) === String(id))
    : target?.legacy && records.filter(record => record.id == null && isDeepStrictEqual(record, target.legacy));
  if (matches?.length === 1) return matches[0];
  throw studioError(409, 'This record changed or is no longer available. Refresh the workspace to see the latest version.');
}

function updateContentStudio(current, request, now = new Date().toISOString()) {
  const { action, target, requestId, draft } = request || {};
  const content = current.content;
  const approvals = current.approvals;
  let updates;
  let record;
  let message;

  if (action === 'delete-draft') {
    const existing = findRecord(content, target);
    updates = { content: content.filter(item => item !== existing) };
    message = 'Content draft deleted.';
  } else if (action === 'approve' || action === 'reject') {
    const existing = findRecord(approvals, target);
    const status = action === 'approve' ? 'Approved' : 'Rejected';
    if (existing.status === status) return { next: current, result: { record: existing } };
    if (existing.status !== 'Pending') throw studioError(409, 'This approval has already been decided.');
    record = { ...existing, status, decidedAt: now };
    updates = { approvals: approvals.map(item => item === existing ? record : item) };
    message = status === 'Approved' ? 'Approval recorded.' : 'Rejection recorded.';
  } else if (action === 'save-draft' || action === 'request-approval') {
    if (typeof requestId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(requestId)) {
      throw studioError(400, 'A valid draft request ID is required.');
    }
    const saving = action === 'save-draft';
    const list = saving ? content : approvals;
    const existing = list.find(item => item.id === requestId);
    if (existing) return { next: current, result: { record: existing } };

    const fromSavedDraft = !saving && Boolean(target);
    const source = fromSavedDraft ? findRecord(content, target) : draft;
    if (typeof source?.title !== 'string' || typeof source?.body !== 'string' || !source.body.trim()) {
      throw studioError(400, 'Enter a title and generate a draft before saving or requesting approval.');
    }
    if (source.title.length > 10000 || source.body.length > 10000) {
      throw studioError(400, 'The title and draft must each be 10,000 characters or fewer.');
    }
    const title = source.title.trim() || 'Untitled draft';
    if (saving) {
      record = {
        id: requestId, title, type: String(source.type || 'Content draft').slice(0, 100),
        body: source.body, status: 'Draft', created: now
      };
      updates = { content: [record, ...content] };
      message = 'Saved a content draft.';
    } else {
      record = {
        id: requestId, title: (fromSavedDraft ? 'Content: ' : 'Content review: ') + title,
        details: source.body, status: 'Pending', created: now
      };
      updates = { approvals: [record, ...approvals] };
      message = 'Submitted content for approval.';
    }
  } else {
    throw studioError(400, 'Choose a valid Content Studio action.');
  }

  const activity = { message, at: now };
  return {
    next: { ...current, ...updates, activity: [activity, ...current.activity].slice(0, 100) },
    result: { record, activity }
  };
}

function scheduledContentReview(run) {
  if (run.department !== 'content' || run.trigger !== 'scheduled') return null;
  return {
    id: 'scheduled-content-' + run.id,
    title: 'Scheduled content review: ' + run.output.title,
    details: [run.output.summary, '', 'Saved drafts in Content Studio:', ...run.output.deliverables.map(item => '• ' + item.title)].join('\n'),
    status: 'Pending', created: run.createdAt, sourceAgentRunId: run.id
  };
}

module.exports = { updateContentStudio, scheduledContentReview };
