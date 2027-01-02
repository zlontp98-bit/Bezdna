// Окно «О игре»: политика конфиденциальности, авторы звуков и лицензии. Тексты лежат отдельными файлами.
const text = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(url); return r.text(); };

const PAGES = {
  privacy: async (box) => {
    const page = new DOMParser().parseFromString(await text('./privacy.html'), 'text/html');
    box.replaceChildren(...page.querySelector('main').childNodes);
  },
  credits: async (box) => {
    const all = await Promise.all([text('./assets/sound/CREDITS.txt'), text('./vendor/THREE-LICENSE')]);
    box.replaceChildren(...['Звук и музыка', 'three.js: трёхмерная графика'].flatMap((name, i) => [
      Object.assign(document.createElement('h3'), { textContent: name }),
      Object.assign(document.createElement('pre'), { textContent: all[i].trim() }),
    ]));
  },
};

export function bindAbout(dialog) {
  const box = dialog.querySelector('.aboutText');
  for (const b of document.querySelectorAll('[data-about]')) b.addEventListener('click', async () => {
    dialog.querySelector('h2').textContent = b.textContent;
    box.replaceChildren();
    dialog.showModal();
    try { await PAGES[b.dataset.about](box); } catch (_) { box.textContent = 'Не удалось открыть текст'; }
    dialog.scrollTop = 0;
  });
  dialog.querySelector('.dismiss').addEventListener('click', () => dialog.close());
}
