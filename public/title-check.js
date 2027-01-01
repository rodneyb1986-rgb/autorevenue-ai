'use strict';
document.getElementById('title-check').addEventListener('submit', event => {
  event.preventDefault();
  const read = id => document.getElementById(id).value.trim().replace(/\s+/g, ' ');
  const title = read('page-title');
  const phrase = read('phrase');
  const output = document.getElementById('feedback');
  const words = value => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  if (!words(title).length || !words(phrase).length) {
    output.textContent = 'Enter a title and a search phrase containing letters or numbers.';
    return;
  }
  const preview = document.createElement('strong');
  preview.textContent = title;
  const tokens = new Set(words(title));
  const missing = [...new Set(words(phrase))].filter(word => !tokens.has(word));
  const tips = [Array.from(title).length + ' characters'];
  tips.push(missing.length ? 'Missing words: ' + missing.join(', ') + '. Add them only if they accurately describe the page.' :
    'All search words appear. Check that the title reads naturally and distinguishes this page from similar offers.');
  if (Array.from(title).length > 60) tips.push('The title may be cut short. Move the most specific details to the front.');
  tips.push('This is a text preview. Search engines may show a different title.');
  const parts = title.split(/\s+[|–—-]\s+/);
  const brand = parts.length > 1 ? parts.at(-1) : '';
  const draft = phrase.charAt(0).toUpperCase() + phrase.slice(1) +
    (brand && !phrase.toLowerCase().includes(brand.toLowerCase()) ? ' | ' + brand : '');
  output.replaceChildren(preview, tips.join('\n'));
  if (missing.length && draft.length <= 180 && output.append) {
    const label = document.createElement('p');
    label.textContent = 'Example to edit · ' + Array.from(draft).length + ' characters. Verify the wording and keep important model or location details.';
    const result = document.createElement('strong');
    result.textContent = draft;
    const button = document.createElement('button');
    button.className = 'btn';
    button.type = 'button';
    button.textContent = 'Edit this example';
    button.addEventListener('click', () => {
      const input = document.getElementById('page-title');
      input.value = draft;
      input.focus();
      output.textContent = 'Edit the example above and check again. Your original title was “' + title + '”.';
    });
    output.append(label, result, button);
  }
});

