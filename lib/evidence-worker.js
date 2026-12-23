'use strict';
const { validateAgentPlan } = require('./agent-plan');

function eligibleEvidenceTask(task) {
  if (!task?.id || task.executionBrief || !['New', 'In progress'].includes(task.status)
      || !['revenue_experiment', 'measurement'].includes(task.type)
      || !task.plan?.createdAt || task.plan.budgetCapUsd !== 0
      || task.plan.operation !== 'review_workspace_evidence') return false;
  try { validateAgentPlan(task.plan); } catch { return false; }
  return true;
}

// Queue references only. Never interpret free-form plan steps as commands.
async function enqueueEvidence(queue, tasks) {
  const candidates = tasks.filter(eligibleEvidenceTask)
    .sort((a, b) => (Number(b.priorityScore) || 0) - (Number(a.priorityScore) || 0));
  let added = 0;
  for (const task of candidates) {
    const payload = { taskId: task.id, planCreatedAt: task.plan.createdAt };
    const key = 'workspace.evidence:' + task.id + ':' + task.plan.createdAt;
    if (await queue.enqueue('workspace.evidence', payload, key)) added++;
    if (added === 3) break;
  }
  return added;
}

function targetTask(tasks, payload) {
  if (!payload?.taskId || !payload.planCreatedAt) return null;
  return tasks.find(task => task?.id === payload.taskId
    && task.plan?.createdAt === payload.planCreatedAt && eligibleEvidenceTask(task)) || null;
}

module.exports = { enqueueEvidence, targetTask };
