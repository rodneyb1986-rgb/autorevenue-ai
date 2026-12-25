let adminOverviewRequest;

function adminCustomerTable(customers, includeBilling) {
  if (!customers.length) return '<p class="muted">No customer records to show.</p>';
  const rows = customers.map(customer => {
    const plan = { paid: 'Active', trial: 'Trial', inactive: 'Inactive' }[customer.access] || 'Unknown';
    const audit = customer.auditStatus ? 'Audit ' + customer.auditStatus : 'No audit yet';
    const date = customer.activityAt ? new Date(customer.activityAt).toLocaleString() : '—';
    const status = customer.auditStatus === 'failed' ? ' attention' : customer.auditStatus === 'completed' ? ' ready' : '';
    const billing = customer.billingStatus ? customer.billingStatus.replace(/_/g, ' ') : '—';
    return '<tr><td><strong>' + esc(customer.project || customer.email) + '</strong>' +
      (includeBilling && customer.project ? '<br><small>' + esc(customer.email) + '</small>' : '') +
      '</td><td><span class="workspace-chip' + (customer.access === 'paid' ? ' ready' : '') + '">' + esc(plan) +
      '</span></td><td><span class="workspace-chip' + status + '">' + esc(audit) + '</span></td>' +
      (includeBilling ? '<td>' + esc(billing) + '</td>' : '') +
      '<td>' + esc(date) + '</td></tr>';
  });
  return '<table><thead><tr><th scope="col">Customer</th><th scope="col">Plan status</th>' +
    '<th scope="col">Latest agent run</th>' + (includeBilling ? '<th scope="col">Billing status</th>' : '') +
    '<th scope="col">Time</th></tr></thead><tbody>' + rows.join('') + '</tbody></table>';
}

function adminRunsChart(days) {
  const highest = Math.max(1, ...days.map(day => day.completed + day.failed));
  if (!days.some(day => day.completed || day.failed)) {
    return '<p class="muted">No background jobs completed or failed during this window.</p>';
  }
  return '<div class="portal-chart-plot">' + days.map(day => {
    const label = new Date(day.date + 'T00:00:00Z').toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' });
    const completedHeight = Math.round(160 * day.completed / highest);
    const failedHeight = Math.round(160 * day.failed / highest);
    return '<div class="portal-chart-day"><div class="portal-chart-column" aria-hidden="true">' +
      '<span style="height:' + completedHeight + 'px"></span><span style="height:' + failedHeight + 'px"></span>' +
      '</div><small>' + esc(label) + '</small><small><span class="portal-sr-only">Completed: </span>' + day.completed +
      ' / <span class="portal-sr-only">failed: </span>' + day.failed + '</small></div>';
  }).join('') + '</div>';
}

function openAdminQueue() {
  view('agents');
  $('#agent-autopilot').scrollIntoView({ block: 'start' });
}

function openAdminBilling() {
  view('customers');
}

async function loadAdminOverview() {
  if (adminOverviewRequest) return adminOverviewRequest;
  adminOverviewRequest = (async () => {
    try {
      const data = await api('/api/admin/overview');
      $('#admin-trials').textContent = data.trials.toLocaleString();
      $('#admin-paid').textContent = data.paid.toLocaleString();
      $('#admin-mrr').textContent = money(data.monthlyTestRevenueCents / 100);
      $('#admin-failed').textContent = data.failedJobs.toLocaleString();
      $('#admin-worker-status').textContent = data.automationEnabled ? 'Queue available' : 'Automation paused';
      $('#admin-worker-status').classList.toggle('ready', data.automationEnabled);
      $('#admin-run-chart').innerHTML = adminRunsChart(data.dailyRuns);

      const attention = [];
      if (data.failedJobs) attention.push('<button class="portal-attention-row" type="button" data-open-queue><strong>' +
        data.failedJobs + (data.failedJobs === 1 ? ' failed job' : ' failed jobs') + '</strong><small>See attempts and error details</small></button>');
      if (data.billingIssues) attention.push('<button class="portal-attention-row" type="button" data-open-billing><strong>' +
        data.billingIssues + (data.billingIssues === 1 ? ' billing issue' : ' billing issues') + '</strong><small>See customer billing status</small></button>');

      $('#admin-attention-count').textContent = (data.failedJobs + data.billingIssues) + ' open';
      $('#admin-attention-list').innerHTML = attention.join('') || '<p class="muted">No failed jobs or subscription billing issues reported.</p>';
      $('#admin-attention-list [data-open-queue]')?.addEventListener('click', openAdminQueue);
      $('#admin-attention-list [data-open-billing]')?.addEventListener('click', openAdminBilling);
      const review = $('#admin-review-issues');
      review.textContent = data.failedJobs || !data.billingIssues ? 'Open job queue' : 'Review billing status';
      review.onclick = data.failedJobs || !data.billingIssues ? openAdminQueue : openAdminBilling;

      $('#admin-customer-activity').innerHTML = adminCustomerTable(data.customers.filter(customer => customer.activityAt).slice(0, 6), false);
      $('#admin-customer-directory').innerHTML = adminCustomerTable(data.customers, true);
    } catch (error) {
      const unavailable = '<p class="muted">' + esc(error.message) + '</p>';
      ['admin-trials', 'admin-paid', 'admin-mrr', 'admin-failed', 'admin-attention-count'].forEach(id => {
        document.getElementById(id).textContent = '—';
      });
      const status = $('#admin-worker-status');
      status.textContent = 'Queue status unavailable';
      status.classList.remove('ready');
      ['admin-run-chart', 'admin-attention-list', 'admin-customer-activity', 'admin-customer-directory'].forEach(id => {
        document.getElementById(id).innerHTML = unavailable;
      });
    }
  })();
  try { await adminOverviewRequest; }
  finally { adminOverviewRequest = null; }
}

document.querySelector('[data-worker-link]').addEventListener('click', openAdminQueue);
document.getElementById('admin-customers-refresh').addEventListener('click', loadAdminOverview);
document.getElementById('admin-overview-refresh').addEventListener('click', loadAdminOverview);
document.getElementById('admin-review-issues').onclick = openAdminQueue;
