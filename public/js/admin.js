// Admin dashboard interactions
(() => {
  const side = document.getElementById('adminSide');
  const btn = document.getElementById('sideToggle');
  if (btn) btn.addEventListener('click', () => side.classList.toggle('open'));

  document.querySelectorAll('.toast').forEach(t => {
    const b = t.querySelector('.toast-close');
    if (b) b.onclick = () => t.remove();
    setTimeout(() => t.remove(), 7000);
  });

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-confirm]');
    if (b && !confirm(b.dataset.confirm)) e.preventDefault();
  });
})();
