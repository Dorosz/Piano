const { ipcRenderer } = require('electron');

window.addEventListener('DOMContentLoaded', () => {
  const query = new URLSearchParams(location.search), input = document.querySelector('input');
  document.querySelector('label').firstChild.textContent = query.get('text');
  input.value = query.get('value');
  input.select();
  const answer = (value) => ipcRenderer.send('prompt-answer', value);
  document.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); answer(input.value); });
  document.querySelector('#nie').addEventListener('click', () => answer(null));
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') answer(null); });
});
