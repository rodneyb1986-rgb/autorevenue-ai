'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { DEPARTMENT_SCHEDULE, getDueDepartmentJobs } = require('../lib/agent-schedule');

const levels = { masterEnabled:true, departments:{seo:2,content:3,social:2,leads:1,revenue:3,email:0} };

test('daily revenue run is scheduled every UTC day when enabled', () => {
  for (let day=0; day<7; day++) {
    const due=getDueDepartmentJobs(new Date(Date.UTC(2026,11,20+day,12)),levels);
    assert.ok(due.some(job=>job.department==='revenue'));
  }
});

test('department cadence is staggered and email stays off', () => {
  const sunday=getDueDepartmentJobs(new Date('2026-12-20T12:00:00Z'),levels).map(x=>x.department);
  const monday=getDueDepartmentJobs(new Date('2026-12-21T12:00:00Z'),levels).map(x=>x.department);
  const tuesday=getDueDepartmentJobs(new Date('2026-12-22T12:00:00Z'),levels).map(x=>x.department);
  assert.deepEqual(sunday,['revenue']);
  assert.deepEqual(monday,['revenue','seo']);
  assert.deepEqual(tuesday,['revenue','content']);
  assert.ok(![...sunday,...monday,...tuesday].includes('email'));
});

test('master pause and department level gates prevent enqueueing', () => {
  assert.deepEqual(getDueDepartmentJobs(new Date('2026-12-21T12:00:00Z'),{...levels,masterEnabled:false}),[]);
  assert.deepEqual(getDueDepartmentJobs(new Date('2026-12-21T12:00:00Z'),{masterEnabled:true,departments:{seo:1,revenue:1}}),[]);
});

test('dedupe keys are stable within a UTC day and change on the next day', () => {
  const a=getDueDepartmentJobs(new Date('2026-12-21T00:01:00Z'),levels);
  const b=getDueDepartmentJobs(new Date('2026-12-21T23:59:00Z'),levels);
  const c=getDueDepartmentJobs(new Date('2026-12-22T00:01:00Z'),levels);
  assert.equal(a.find(x=>x.department==='revenue').dedupeKey,b.find(x=>x.department==='revenue').dedupeKey);
  assert.notEqual(a.find(x=>x.department==='revenue').dedupeKey,c.find(x=>x.department==='revenue').dedupeKey);
});

test('invalid dates safely schedule nothing', () => {
  assert.deepEqual(getDueDepartmentJobs(new Date('invalid'),levels),[]);
  assert.deepEqual(getDueDepartmentJobs('not a date',levels),[]);
});

test('email remains unscheduled even if its level is raised until an explicit cadence is defined', () => {
  const raised={...levels,departments:{...levels.departments,email:4}};
  for(let day=0;day<7;day++) assert.ok(!getDueDepartmentJobs(new Date(Date.UTC(2026,11,20+day,12)),raised).some(x=>x.department==='email'));
  assert.deepEqual(DEPARTMENT_SCHEDULE.email.days,[]);
});
