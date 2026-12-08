'use strict';

function masterAutomationEnabled(settings = {}) {
  return settings.masterEnabled !== false;
}

function departmentPermission(settings = {}, department, minimumLevel = 1) {
  if (!masterAutomationEnabled(settings)) return { allowed: false, level: 0, reason: 'master_paused' };
  const raw = settings.departments && settings.departments[department] !== undefined
    ? settings.departments[department]
    : 0;
  const level = Number(raw);
  if (!Number.isInteger(level) || level < 0 || level > 4) {
    return { allowed: false, level: 0, reason: 'invalid_level' };
  }
  if (!Number.isInteger(minimumLevel) || minimumLevel < 0 || minimumLevel > 4) {
    throw new Error('minimumLevel must be an integer from 0 to 4.');
  }
  return { allowed: level >= minimumLevel, level, reason: level >= minimumLevel ? 'allowed' : 'below_level' };
}

module.exports = { masterAutomationEnabled, departmentPermission };
