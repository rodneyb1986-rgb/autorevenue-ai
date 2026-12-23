'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const token = sessionStorage.getItem('autorevenue_session') || '';
  let currentPage = 1;
  let totalPages = 0;
  let publishingEnabled = false;
  let products = [];
  let activeProposal = null;

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }
  async function api(url, options = {}) {
    if (!token) throw new Error('Sign in to the AutoRevenue admin workspace first.');
    const response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) throw new Error('Your AutoRevenue session expired. Sign in again.');
    if (!response.ok) throw new Error(data.error || 'Request failed with HTTP ' + response.status);
    return data;
  }
  function status(message, good) {
    $('status').className = 'hseo-status ' + (good ? 'good' : 'bad');
    $('status').textContent = message;
  }
  async function checkConnections() {
    $('check').disabled = true;
    $('check').textContent = 'Checking…';
    try {
      const result = await api('/api/hayspear/status');
      publishingEnabled = result.writesEnabled === true;
      status(
        (result.managerOnline ? 'SEO Manager online' : 'SEO Manager status not confirmed') +
        ' · ' + (result.bigCommerceConnected ? 'BigCommerce connected' : 'BigCommerce not connected') +
        ' · ' + result.sampleCount + ' sample product(s) · Publishing ' + (publishingEnabled ? 'enabled' : 'locked'),
        result.managerOnline && result.bigCommerceConnected
      );
    } catch (error) {
      status(error.message, false);
    } finally {
      $('check').disabled = false;
      $('check').textContent = 'Check connections';
    }
  }
  function renderProducts() {
    $('products').innerHTML = products.map(product => '<tr>' +
      '<td><strong>' + esc(product.name) + '</strong><small>' + esc(product.customUrl || '') + '</small></td>' +
      '<td>' + esc(product.sku || '—') + '</td>' +
      '<td class="hseo-field">' + esc(product.pageTitle || 'Missing') + '</td>' +
      '<td class="hseo-field">' + esc(product.metaDescription || 'Missing') + '</td>' +
      '<td><button class="hseo-button primary" data-mode="catalog" data-propose="' + esc(product.id) + '">Catalog draft</button> ' +
      '<button class="hseo-button" data-propose="' + esc(product.id) + '">AI recommendation</button></td>' +
      '</tr>').join('');
    $('products').querySelectorAll('[data-propose]').forEach(button => {
      button.addEventListener('click', () => generateProposal(button.dataset.propose, button));
    });
    $('catalog-message').textContent = products.length + ' product(s) loaded on this page.';
    $('page-label').textContent = 'Page ' + currentPage + (totalPages ? ' of ' + totalPages : '');
    $('previous').disabled = currentPage <= 1;
    $('next').disabled = !totalPages || currentPage >= totalPages;
  }
  async function loadProducts(page = 1) {
    $('load').disabled = true;
    $('catalog-message').textContent = 'Loading BigCommerce products…';
    try {
      const result = await api('/api/hayspear/products?page=' + page + '&limit=50');
      products = Array.isArray(result.data) ? result.data : [];
      currentPage = Number(result.pagination?.currentPage || page);
      totalPages = Number(result.pagination?.totalPages || 0);
      renderProducts();
    } catch (error) {
      $('catalog-message').textContent = error.message;
      $('products').innerHTML = '';
    } finally {
      $('load').disabled = false;
    }
  }
  async function loadCategories() {
    $('categories').disabled = true;
    $('categories-list').textContent = 'Loading categories…';
    try {
      const result = await api('/api/hayspear/categories?page=1&limit=100');
      const rows = Array.isArray(result.data) ? result.data : [];
      $('categories-list').innerHTML = '<h3>Hayspear categories</h3><ul>' +
        rows.map(row => '<li>' + esc(row.name) + ' <span class="hseo-muted">#' + esc(row.id) + '</span></li>').join('') +
        '</ul><p class="hseo-muted">' + rows.length + ' category records on the first page.</p>';
    } catch (error) {
      $('categories-list').textContent = error.message;
    } finally {
      $('categories').disabled = false;
    }
  }
  function renderProposal(result) {
    activeProposal = result;
    const before = result.before || {};
    const proposed = result.proposed || {};
    $('proposal-area').innerHTML =
      '<article class="hseo-proposal">' +
      '<h3>' + esc(result.product?.name || 'Product SEO proposal') + '</h3>' +
      '<p class="hseo-muted">' + esc(result.product?.sku || '') + (result.product?.url ? ' · ' + esc(result.product.url) : '') + '</p>' +
      '<div class="hseo-grid">' +
      '<div><span class="hseo-label">Current page title</span><div class="hseo-value">' + esc(before.page_title || 'Missing') + '</div></div>' +
      '<div><span class="hseo-label">Proposed page title</span><div class="hseo-value">' + esc(proposed.page_title || '') + '</div></div>' +
      '<div><span class="hseo-label">Current meta description</span><div class="hseo-value">' + esc(before.meta_description || 'Missing') + '</div></div>' +
      '<div><span class="hseo-label">Proposed meta description</span><div class="hseo-value">' + esc(proposed.meta_description || '') + '</div></div>' +
      '</div>' +
      '<h4>Why this recommendation</h4><p>' + esc(result.rationale || 'No rationale returned.') + '</p>' +
      '<p class="hseo-muted">' + esc(result.evidenceNote || '') + '</p>' +
      (result.searchConsole?.clicks !== undefined ?
        '<p class="hseo-muted">Exact-page Search Console evidence · ' + esc(result.searchConsole.clicks) + ' clicks · ' +
        esc(result.searchConsole.impressions) + ' impressions · ' + esc(result.searchConsole.startDate) + ' to ' + esc(result.searchConsole.endDate) + '</p>' :
        '<p class="hseo-muted">No exact product-page Search Console row was available for this proposal.</p>') +
      '<p class="hseo-muted">Proposal expires: ' + esc(result.expiresAt || 'not supplied') + '</p>' +
      (publishingEnabled ?
        '<div class="hseo-actions"><button id="publish-proposal" class="hseo-button primary">Approve and publish these exact fields</button></div>' :
        '<div class="hseo-warn">Publishing is locked on the production connection. This proposal has not changed BigCommerce. Review the text; publishing can be enabled separately after owner approval.</div>') +
      '</article>';
    const publish = $('publish-proposal');
    if (publish) publish.addEventListener('click', publishProposal);
  }
  async function generateProposal(id, button) {
    const originalLabel = button.textContent;
    const catalog = button.dataset.mode === 'catalog';
    const controls = $('products').querySelectorAll('[data-propose]');
    controls.forEach(control => { control.disabled = true; });
    activeProposal = null;
    button.textContent = 'Generating…';
    $('proposal-area').textContent = 'Reviewing the product details and any exact-page Search Console evidence…';
    try {
      const result = await api('/api/hayspear/products/' + encodeURIComponent(id) + '/proposal', {
        method: 'POST', body: JSON.stringify(catalog ? { mode: 'catalog' } : {})
      });
      renderProposal(result);
    } catch (error) {
      $('proposal-area').textContent = error.message;
    } finally {
      controls.forEach(control => { control.disabled = false; });
      button.textContent = originalLabel;
    }
  }
  async function publishProposal() {
    if (!activeProposal?.approvalToken) return;
    const approved = window.confirm('Approve and publish only the exact page title and meta description shown above to Hayspear.com?');
    if (!approved) return;
    const button = $('publish-proposal');
    button.disabled = true;
    button.textContent = 'Publishing and verifying…';
    try {
      const result = await api('/api/hayspear/products/' + encodeURIComponent(activeProposal.product.id) + '/publish', {
        method: 'POST',
        body: JSON.stringify({ approved: true, approvalToken: activeProposal.approvalToken })
      });
      $('proposal-area').innerHTML = '<div class="hseo-status good">Published and verified in BigCommerce. Reload the product catalog to confirm the saved metadata.</div>';
      activeProposal = null;
      await loadProducts(currentPage);
    } catch (error) {
      $('proposal-area').innerHTML = '<div class="hseo-warn">' + esc(error.message) + '</div>';
      button.disabled = false;
      button.textContent = 'Approve and publish these exact fields';
    }
  }

  $('check').addEventListener('click', checkConnections);
  $('load').addEventListener('click', () => loadProducts(1));
  $('categories').addEventListener('click', loadCategories);
  $('previous').addEventListener('click', () => loadProducts(Math.max(1, currentPage - 1)));
  $('next').addEventListener('click', () => loadProducts(currentPage + 1));
  if (!token) status('Sign in at /admin, then open this page again.', false);
  else {
    checkConnections();
    loadSearchReview();
  }
  async function loadSearchReview() {
    const target = $('search-review');
    if (!target) return;
    try {
      const {status,report} = await api('/api/hayspear/search-review');
      if (!report) {
        target.textContent = status === 'failed' ? 'Search review failed. Check access to sc-domain:hayspear.com.' :
          'No report yet. Daily checks require a connected Search Console account. Job status · ' + status;
        return;
      }
      const line = row => '<p><a style="color:#8ddcf0;overflow-wrap:anywhere" href="https://hayspear.com' +
        esc(row.path) + '/" target="_blank" rel="noopener noreferrer">' + esc(row.path.slice(1).replaceAll('-', ' ')) +
        '</a><br>' + Number(row.clicks) + ' clicks · ' + Number(row.impressions) + ' impressions · ' +
        (100 * row.ctr).toFixed(1) + '% CTR · position ' + Number(row.position).toFixed(1) + '</p>';
      target.innerHTML = '<p>' + esc(report.startDate) + ' through ' + esc(report.endDate) + ' · Latest job ' + esc(status) +
        '</p><h3>Metal buildings</h3>' + (report.building ? line(report.building) : '<p>No matching page in the returned search results.</p>') +
        '<h3>Pages to review</h3><p>At least 500 impressions, under 2% click-through and an average position of 15 or better.</p>' +
        (report.opportunities.map(line).join('') || '<p>No matching pages.</p>');
    } catch { target.textContent = 'Search review unavailable. You can still use the catalog below.'; }
  }
})();