'use strict';

const DEPARTMENT_SCHEDULE = Object.freeze({
  // UTC days: 0 Sunday through 6 Saturday. Each enabled department gets a
  // bounded internal-draft run only on its assigned days.
  revenue: Object.freeze({ days: [0,1,2,3,4,5,6], minimumLevel: 2, cadence: 'daily' }),
  seo: Object.freeze({ days: [1,4,6], minimumLevel: 2, cadence: 'three times weekly' }),
  content: Object.freeze({ days: [2,5], minimumLevel: 2, cadence: 'twice weekly' }),
  social: Object.freeze({ days: [3,6], minimumLevel: 2, cadence: 'twice weekly' }),
  leads: Object.freeze({ days: [4], minimumLevel: 1, cadence: 'weekly' }),
  email: Object.freeze({ days: [], minimumLevel: 2, cadence: 'off by default' })
});

function getDueDepartmentJobs(now = new Date(), automation = {}) {
  const date = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(date.getTime()) || automation.masterEnabled === false) return [];
  const day = date.getUTCDay();
  const bucket = Math.floor(date.getTime() / 86400000);
  return Object.entries(DEPARTMENT_SCHEDULE)
    .filter(([department, config]) => config.days.includes(day) &&
      Number(automation.departments?.[department] ?? 0) >= config.minimumLevel)
    .map(([department, config]) => ({
      department,
      cadence: config.cadence,
      dedupeKey: 'department:' + department + ':' + bucket
    }));
}

module.exports = { DEPARTMENT_SCHEDULE, getDueDepartmentJobs };
